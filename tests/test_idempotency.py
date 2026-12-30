from decimal import Decimal

import pandas as pd
import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from etl import load, run


def test_csv_replay_and_corrections_preserve_pitch_identity(pg_sessions, tmp_path, day, synthetic, batch):
    assert run.process_day(day, tmp_path, batch(synthetic)) == "success"
    assert run.process_day(day, tmp_path) == "success"
    corrected = synthetic.assign(
        release_speed=[101, 80], type=["S", "S"], description=["called_strike", "swinging_strike"],
        launch_speed=[None, None], launch_angle=[None, None], hit_distance_sc=[None, None],
    )
    assert run.process_day(day, tmp_path, batch(corrected)) == "success"
    with pg_sessions() as db:
        assert db.execute(text("""
            SELECT inserted_count, updated_count FROM etl_runs ORDER BY run_id
        """)).all() == [(2, 0), (0, 0), (0, 2)]
        assert db.scalar(text("SELECT count(*) FROM pitches")) == 2
        assert db.scalar(text("SELECT count(*) FROM batted_balls")) == 0
        assert db.scalar(text("SELECT velocity_kmh FROM tracking_data JOIN pitches USING (pitch_id) "
                              "WHERE pitch_number=1")) == Decimal("162.54")
    assert len(list(tmp_path.rglob("*.parquet"))) == 2


def test_bad_rows_are_logged_without_blocking_good_pitches(pg_sessions, tmp_path, day, synthetic, batch):
    raw = pd.concat([synthetic, synthetic.iloc[:1], synthetic.iloc[:1].assign(pitcher=None)], ignore_index=True)
    assert run.process_day(day, tmp_path, batch(raw)) == "success"
    with pg_sessions() as db:
        assert db.execute(text("""
            SELECT fetched_count, accepted_count, rejected_count, duplicate_count, inserted_count FROM etl_runs
        """)).one() == (4, 2, 1, 1, 2)
        issue = db.execute(text("SELECT rule_name, raw_payload FROM rejected_records")).one()
        assert issue.rule_name == "DQ03_player_ids"
        assert issue.raw_payload["pitcher"] is None


def test_fk_failure_rolls_back_writes_and_keeps_log(pg_sessions, monkeypatch, tmp_path, day, synthetic, batch):
    normal_load = load.load_day

    def load_then_fail(db, accepted):
        normal_load(db, accepted)
        db.execute(text("INSERT INTO tracking_data (pitch_id) VALUES (-1)"))

    monkeypatch.setattr(load, "load_day", load_then_fail)
    assert run.process_day(day, tmp_path, batch(synthetic)) == "failed"
    with pg_sessions() as db:
        assert db.scalar(text("SELECT count(*) FROM pitches")) == 0
        assert db.scalar(text("SELECT count(*) FROM players")) == 0
        assert db.execute(text("SELECT status, fetched_count, inserted_count FROM etl_runs")).one() == ("failed", 2, 0)
        assert db.scalar(text("SELECT status FROM quality_checks WHERE rule_name LIKE 'DQ11%'")) == "fail"


def test_unique_constraint(pg_sessions, tmp_path, day, synthetic, batch):
    run.process_day(day, tmp_path, batch(synthetic))
    with pytest.raises(IntegrityError) as exc, pg_sessions.begin() as db:
        db.execute(text("""
            INSERT INTO pitches (game_id, pitcher_id, batter_id, at_bat_number, pitch_number)
            SELECT game_id, pitcher_id, batter_id, at_bat_number, pitch_number FROM pitches LIMIT 1
        """))
    assert exc.value.orig.sqlstate == "23505"


def test_empty_export_and_missing_schema_are_separate(pg_sessions, tmp_path, day, synthetic, batch):
    assert run.process_day(day, tmp_path, batch(synthetic.iloc[:0])) == "empty"
    assert run.process_day(day, tmp_path, batch(synthetic.drop(columns="game_pk"))) == "failed"
    with pg_sessions() as db:
        assert db.scalars(text("SELECT status FROM etl_runs ORDER BY run_id")).all() == ["empty", "failed"]
        assert db.scalar(text("SELECT status FROM quality_checks WHERE rule_name LIKE 'DQ01%' "
                              "ORDER BY run_id DESC LIMIT 1")) == "fail"


def test_serialization_failure_retries_once(pg_sessions, monkeypatch, tmp_path, day, synthetic, batch):
    normal_load = load.load_day
    delays = []

    def retryable_load(db, accepted):
        if not delays:
            db.execute(text("DO $$ BEGIN RAISE SQLSTATE '40001'; END $$"))
        return normal_load(db, accepted)

    monkeypatch.setattr(load, "load_day", retryable_load)
    monkeypatch.setattr(run, "sleep", delays.append)
    assert run.process_day(day, tmp_path, batch(synthetic)) == "success"
    assert delays == [0.25]
    with pg_sessions() as db:
        assert db.scalar(text("SELECT inserted_count FROM etl_runs")) == 2


def test_real_stage_times_are_recorded_for_success_and_failure(pg_sessions, monkeypatch, tmp_path, day, synthetic, batch):
    assert run.process_day(day, tmp_path, batch(synthetic)) == "success"
    monkeypatch.setattr(load, "load_day", lambda *_: (_ for _ in ()).throw(RuntimeError("stop")))
    assert run.process_day(day, tmp_path, batch(synthetic)) == "failed"
    with pg_sessions() as db:
        rows = db.execute(text("SELECT run_id,stage,status,ended_at>=started_at AS ordered FROM etl_stage_runs ORDER BY run_id,started_at")).all()
    first, second = ([r for r in rows if r.run_id == i] for i in sorted({r.run_id for r in rows}))
    assert [r.stage for r in first] == ["raw_storage", "extract", "transform", "validation", "postgresql"]
    assert {r.status for r in first} == {"success"}
    assert [r.status for r in second][-1] == "failed"
    assert all(r.ordered for r in rows)
