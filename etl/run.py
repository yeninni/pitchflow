"""Run daily imports and replay by source using one audited ETL transaction."""

import argparse
from contextlib import contextmanager
from datetime import date, datetime, timezone
import json
import logging
from pathlib import Path
from time import sleep

import pandas as pd
from sqlalchemy import bindparam, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.exc import DBAPIError

from backend.app.config import get_settings
from backend.app.db import SessionLocal
from etl import collect, load, load_bulk, validate
from etl.adapters.base import SourceAdapter
from etl.adapters.kbo_csv import KboCsv
from etl.adapters.kbo_playbyplay import KboPlayByPlay
from etl.adapters.mlb_statcast import MlbStatcast

MLB = MlbStatcast()

logger = logging.getLogger(__name__)


def record_quality(db, run_id, raw, result, source_error_keys):
    db.execute(text("""
        INSERT INTO quality_checks (run_id, rule_name, severity, evaluated_count, failed_count, status)
        VALUES (:run_id, :rule, :severity, :evaluated, :failed, :status)
    """), [vars(check) | {"run_id": run_id, "status": check.status} for check in result.checks])
    if not result.rejected:
        return
    rejected_rows = json.loads(raw.loc[list(result.rejected)].to_json(orient="records"))
    db.execute(text("""
        INSERT INTO rejected_records (run_id, source_key, rule_name, raw_payload)
        VALUES (:run_id, :source_key, :rule, :payload)
    """).bindparams(bindparam("payload", type_=JSONB)), [
        {
            "run_id": run_id,
            "source_key": "/".join(str(row.get(key)) for key in source_error_keys)[:128],
            "rule": rule,
            "payload": row,
        }
        for row, rules in zip(rejected_rows, result.rejected.values(), strict=True)
        for rule in rules
    ])


@contextmanager
def stage(stages, name, incoming=None):
    """Time one real step. The caller sets ``output_count`` on the yielded record."""
    record = {"stage": name, "started_at": datetime.now(timezone.utc), "input_count": incoming, "output_count": None, "status": "failed"}
    stages[name] = record
    try:
        yield record
        record["status"] = "success"
    finally:
        record["ended_at"] = datetime.now(timezone.utc)


def record_stages(db, run_id, stages):
    if stages:
        db.execute(text("""
            INSERT INTO etl_stage_runs (run_id, stage, status, started_at, ended_at, input_count, output_count)
            VALUES (:run_id, :stage, :status, :started_at, :ended_at, :input_count, :output_count)
        """), [row | {"run_id": run_id} for row in stages.values()])


def finish_run(db, run_id, counts, status, *, error=None):
    db.execute(text("""
        UPDATE etl_runs
        SET ended_at=clock_timestamp(), status=:status, error_message=:error,
            fetched_count=:fetched, accepted_count=:accepted, rejected_count=:rejected,
            duplicate_count=:duplicate, non_pitch_count=:non_pitch, inserted_count=:inserted, updated_count=:updated,
            source_ref=:source_ref, raw_path=:raw_path, source_sha256=:source_sha256,
            schema_version=:schema_version
        WHERE run_id=:run_id
    """), counts | {"status": status, "error": error, "run_id": run_id})


def replay_raw(db, day, scope):
    row = db.execute(text("""
        SELECT raw_path, source_ref, source_sha256, schema_version FROM etl_runs
        WHERE requested_date=:day AND league=:league AND source=:source AND status IN ('success', 'empty') AND raw_path IS NOT NULL
        ORDER BY ended_at DESC, run_id DESC LIMIT 1
    """), scope | {"day": day}).one_or_none()
    if row is None:
        raise ValueError(f"{day}: 저장된 원본이 없습니다. 공식 CSV를 --csv로 지정하세요.")
    if row.schema_version != scope["version"]:
        raise ValueError("the last source snapshot requires a different adapter version")
    return Path(row.raw_path), row.source_ref, row.source_sha256


def register_profile(db, scope, definition):
    db.execute(text("""
        INSERT INTO source_profiles (league, source, schema_version, definition)
        VALUES (:league, :source, :version, :definition) ON CONFLICT DO NOTHING
    """).bindparams(bindparam("definition", type_=JSONB)), scope | {"definition": definition})
    saved = db.scalar(text("""
        SELECT definition FROM source_profiles WHERE (league, source, schema_version)=(:league, :source, :version)
    """), scope)
    if saved != definition:
        raise ValueError("source schema version already exists with a different manifest")


def process_day(day, raw_dir, batch=None, *, replay=True, adapter: SourceAdapter = MLB):
    profile = adapter.profile
    scope = {"league": profile.league, "source": profile.source, "version": profile.schema_version}
    key_columns = ("game_pk", "at_bat_number", "pitch_number")
    if isinstance(adapter, KboCsv):
        key_columns = tuple(adapter.manifest.columns[key] for key in key_columns)
    with SessionLocal.begin() as db:
        run_id = db.execute(text("""
            INSERT INTO etl_runs (requested_date, started_at, status, league, source, schema_version)
            VALUES (:day, clock_timestamp(), 'running', :league, :source, :version) RETURNING run_id
        """), scope | {"day": day}).scalar_one()

    counts = dict.fromkeys(("fetched", "accepted", "rejected", "duplicate", "non_pitch", "inserted", "updated"), 0)
    counts |= dict.fromkeys(("source_ref", "raw_path", "source_sha256", "schema_version"))
    counts["schema_version"] = profile.schema_version
    raw = None
    result = None
    stages = {}
    try:
        if batch is not None:
            counts.update(fetched=len(batch.frame), source_ref=batch.source_ref,
                          source_sha256=batch.source_sha256, schema_version=profile.schema_version)
            with stage(stages, "raw_storage", len(batch.frame)) as step:
                path = collect.preserve_raw(batch, raw_dir, day, run_id, profile=profile)
                step["output_count"] = len(batch.frame)
        elif not replay:
            raise ValueError(f"{day}: 지정한 CSV에 해당 날짜가 없습니다.")
        else:
            path = None

        for attempt in range(3):
            try:
                with SessionLocal.begin() as db:
                    db.execute(
                        text("SELECT pg_advisory_xact_lock(hashtext(:scope), :ordinal)"),
                        {"scope": f"pitchflow:{profile.league}:{profile.source}", "ordinal": day.toordinal()},
                    )
                    if batch is None:
                        path, counts["source_ref"], counts["source_sha256"] = replay_raw(db, day, scope)
                    counts.update(raw_path=str(path), schema_version=profile.schema_version)
                    with stage(stages, "extract") as step:
                        raw = batch.frame if batch is not None else pd.read_parquet(path)
                        step["output_count"] = len(raw)
                    counts["fetched"] = len(raw)
                    required = validate.check_required_columns(raw, adapter.required_columns)
                    if required.failed:
                        result = validate.Validation([required], {}, set())
                        missing = ", ".join(sorted(adapter.required_columns - set(raw.columns)))
                        raise ValueError(f"DQ01: 필수 필드 누락 ({missing})")

                    with stage(stages, "transform", len(raw)) as step:
                        standard, result = adapter.normalize(raw, day)
                        step["output_count"] = len(standard)
                    with stage(stages, "validation", len(standard)) as step:
                        accepted = standard.drop(index=set(result.rejected) | result.duplicates)
                        step["output_count"] = len(accepted)
                    counts.update(accepted=len(accepted), rejected=len(result.rejected),
                                  duplicate=len(result.duplicates), non_pitch=len(result.non_pitch))
                    status = "empty" if raw.empty else "success"
                    register_profile(db, scope, profile.definition)
                    mlb_native_ids = profile.league == "MLB" and not (
                        accepted[["game_id", "pitcher_id", "batter_id"]].ge(1_000_000_000).any().any()
                    )
                    with stage(stages, "postgresql", len(accepted)) as step:
                        loader = (lambda: load.load_day(db, accepted)) if mlb_native_ids else (lambda: load_bulk.load_day(db, accepted, profile))
                        counts["inserted"], counts["updated"] = loader()
                        step["output_count"] = counts["inserted"] + counts["updated"]
                    fk_check = validate.CheckResult("DQ11_referential_integrity", "error", len(accepted), 0)
                    record_quality(db, run_id, raw, validate.Validation(result.checks + [fk_check],
                                                                        result.rejected, result.duplicates), key_columns)
                    record_stages(db, run_id, stages)
                    finish_run(db, run_id, counts, status)
                break
            except DBAPIError as exc:
                if getattr(exc.orig, "sqlstate", None) not in {"40001", "40P01"} or attempt == 2:
                    raise
                logger.warning("%s transaction retry %d", day, attempt + 1)
                sleep(0.25 * (2 ** attempt))
    except Exception as exc:
        counts.update(inserted=0, updated=0)
        status = "failed"
        sqlstate = getattr(getattr(exc, "orig", None), "sqlstate", None)
        error = f"{type(exc).__name__} (SQLSTATE {sqlstate})" if isinstance(exc, DBAPIError) else str(exc)[:500]
        with SessionLocal.begin() as db:
            if result is not None:
                if sqlstate == "23503":
                    result.checks.append(validate.CheckResult("DQ11_referential_integrity", "error",
                                                               counts["accepted"], 1))
                record_quality(db, run_id, raw, result, key_columns)
            record_stages(db, run_id, stages)
            finish_run(db, run_id, counts, status, error=error)
        logger.error("%s/%s %s run=%s failed: %s", profile.league, profile.source, day, run_id, error)
    else:
        logger.info("%s/%s %s run=%s %s fetched=%s accepted=%s rejected=%s duplicate=%s non_pitch=%s inserted=%s updated=%s",
                    profile.league, profile.source, day, run_id, status, *(counts[k] for k in (
                        "fetched", "accepted", "rejected", "duplicate", "non_pitch", "inserted", "updated"
                    )))
    return status


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    parser = argparse.ArgumentParser(description="PITCHFLOW multi-league ETL")
    parser.add_argument("--start", required=True, type=date.fromisoformat)
    parser.add_argument("--end", required=True, type=date.fromisoformat)
    parser.add_argument("--league", choices=("MLB", "KBO"), default="MLB")
    parser.add_argument("--raw-dir", type=Path)
    parser.add_argument("--csv", type=Path, action="append", default=[])
    parser.add_argument("--parquet", type=Path, action="append", default=[])
    parser.add_argument("--kbo-manifest", type=Path, help="only for a separate authorized CSV export")
    args = parser.parse_args()
    if args.start > args.end:
        parser.error("--start must be on or before --end")
    if args.league == "MLB" and (args.parquet or args.kbo_manifest):
        parser.error("--parquet and --kbo-manifest require --league KBO")
    if args.league == "KBO" and (args.csv and not args.kbo_manifest or args.parquet and args.kbo_manifest):
        parser.error("KBO accepts pinned --parquet or an authorized --csv with --kbo-manifest")
    try:
        adapter = MLB if args.league == "MLB" else (
            KboCsv.from_file(args.kbo_manifest) if args.kbo_manifest else KboPlayByPlay()
        )
        inputs = args.csv or args.parquet
        batches = adapter.read_exports(inputs, args.start, args.end)
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
    default_dir = (Path(get_settings().raw_data_dir) if args.league == "MLB"
                   else Path("data/raw/kbo") / adapter.profile.source)
    raw_dir = args.raw_dir or default_dir
    days = collect.daterange(args.start, args.end)
    if args.parquet:
        if not batches:
            parser.error("no game dates from the pinned release fall inside the selected range")
        days = sorted(batches)
    statuses = [
        process_day(day, raw_dir, batches.get(day), replay=not inputs, adapter=adapter)
        for day in days
    ]
    return int("failed" in statuses)


if __name__ == "__main__":
    raise SystemExit(main())
