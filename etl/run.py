"""ETL 실행 진입점. 날짜별 트랜잭션."""

from __future__ import annotations

import argparse
import logging
from datetime import date, datetime, timezone
from pathlib import Path

import pandas as pd
from sqlalchemy import text

from backend.app.db import SessionLocal
from etl import collect, load, transform, validate

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger("etl")


def parse_date(value: str) -> date:
    return datetime.strptime(value, "%Y-%m-%d").date()


def start_run(db, day: date) -> int:
    row = db.execute(
        text(
            "INSERT INTO etl_runs (requested_date, started_at, status) "
            "VALUES (:d, :t, 'running') RETURNING run_id"
        ),
        {"d": day, "t": datetime.now(timezone.utc)},
    ).scalar_one()
    db.commit()
    return int(row)


def finish_run(db, run_id: int, status: str, **counts) -> None:
    db.execute(
        text(
            "UPDATE etl_runs SET ended_at = :t, status = :s, fetched_count = :fetched, "
            "accepted_count = :accepted, rejected_count = :rejected, "
            "inserted_count = :inserted, updated_count = :updated, error_message = :err "
            "WHERE run_id = :id"
        ),
        {
            "t": datetime.now(timezone.utc),
            "s": status,
            "id": run_id,
            "fetched": counts.get("fetched", 0),
            "accepted": counts.get("accepted", 0),
            "rejected": counts.get("rejected", 0),
            "inserted": counts.get("inserted", 0),
            "updated": counts.get("updated", 0),
            "err": counts.get("error"),
        },
    )
    db.commit()


def record_checks(db, run_id: int, results) -> None:
    db.execute(
        text(
            "INSERT INTO quality_checks (run_id, rule_name, severity, evaluated_count, "
            "failed_count, status) VALUES (:run_id, :rule, :sev, :ev, :fa, :st)"
        ),
        [
            {
                "run_id": run_id,
                "rule": r.rule,
                "sev": r.severity,
                "ev": r.evaluated,
                "fa": r.failed,
                "st": r.status,
            }
            for r in results
        ],
    )


def process_day(day: date, raw_dir: Path) -> dict:
    db = SessionLocal()
    run_id = start_run(db, day)
    try:
        path = collect.collect_day(day, raw_dir)
        raw = pd.read_parquet(path)
        std = transform.standardize(raw)

        results, rejected = validate.run_all(std)
        blocking = [r for r in results if r.severity == "error" and r.failed > 0]
        if blocking:
            record_checks(db, run_id, results)
            db.commit()
            finish_run(db, run_id, "failed", fetched=len(std), error="; ".join(r.rule for r in blocking))
            logger.error("%s blocked by %s", day, [r.rule for r in blocking])
            return {"day": day.isoformat(), "status": "failed"}

        accepted = std.drop(index=rejected.index)
        upsert_players(db, accepted)
        upsert_games(db, accepted)
        inserted = load.upsert_pitches(db, accepted)

        record_checks(db, run_id, results)
        finish_run(
            db,
            run_id,
            "success",
            fetched=len(std),
            accepted=len(accepted),
            rejected=len(rejected),
            inserted=inserted,
        )
        logger.info("%s ok accepted=%d rejected=%d", day, len(accepted), len(rejected))
        return {"day": day.isoformat(), "status": "success", "accepted": len(accepted)}
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        finish_run(db, run_id, "failed", error=str(exc)[:500])
        logger.exception("run failed for %s", day)
        return {"day": day.isoformat(), "status": "failed", "error": str(exc)[:200]}
    finally:
        db.close()


def main() -> None:
    ap = argparse.ArgumentParser(description="BEARS DATA LAB ETL")
    ap.add_argument("--start", required=True, help="YYYY-MM-DD")
    ap.add_argument("--end", required=True, help="YYYY-MM-DD")
    ap.add_argument("--raw-dir", default="data/raw/statcast")
    ap.add_argument("--force", action="store_true", help="원본이 있어도 다시 수집")
    args = ap.parse_args()

    start, end = parse_date(args.start), parse_date(args.end)
    raw_dir = Path(args.raw_dir)
    if args.force:
        for day in collect.daterange(start, end):
            p = collect.raw_path(raw_dir, day)
            if p.exists():
                p.unlink()

    for day in collect.daterange(start, end):
        process_day(day, raw_dir)


if __name__ == "__main__":
    main()
