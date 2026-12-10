"""Synthetic namespace and unsupported-measurement tests in an isolated PostgreSQL schema."""

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from backend.app.db import get_db
from backend.app.main import app
from etl import collect, run
from etl.adapters.kbo_csv import AuthorizedCsvManifest, KboCsv


def authorized_adapter():
    return KboCsv(AuthorizedCsvManifest(
        source="synthetic-test", source_ref="synthetic-test", permission_ref="synthetic fixture",
        schema_version="synthetic-v1", sequence_ref="test rows with ordered pitches",
        columns={name: name for name in collect.REQUIRED_COLUMNS | {"pitch_type", "release_speed", "plate_x", "plate_z"}},
        position_unit="pixel", velocity_unit="km/h", pitch_types={"FF", "SL"},
    ))


def test_external_ids_are_namespaced_and_unsupported_locations_remain_null(
    pg_sessions, tmp_path, day, synthetic, batch,
):
    assert run.process_day(day, tmp_path / "mlb", batch(synthetic)) == "success"
    adapter = authorized_adapter()
    kbo = synthetic.assign(pitch_type=["FF", "new"], plate_x=[123, 124], plate_z=[221, 224])
    assert run.process_day(day, tmp_path / "kbo", batch(kbo), adapter=adapter) == "success"
    assert run.process_day(day, tmp_path / "kbo", adapter=adapter) == "success"

    def db():
        with pg_sessions() as session:
            yield session

    app.dependency_overrides[get_db] = db
    try:
        api = TestClient(app)
        mlb = api.get("/api/v1/overview").json()
        kbo_summary = api.get("/api/v1/overview", params={"league": "KBO"}).json()
        assert (mlb["league"], mlb["pitch_count"]) == ("MLB", 2)
        assert (kbo_summary["league"], kbo_summary["pitch_count"]) == ("KBO", 2)
        assert kbo_summary["sources"][0]["capabilities"]["plate_location"] is False
        games = api.get("/api/v1/games?league=KBO").json()["items"]
        game = games[0]
        assert game["external_id"] == "990001" and game["game_id"] != 990001
        assert api.get(f"/api/v1/games/{game['game_id']}").status_code == 404
        assert api.get("/api/v1/games?league=OTHER").status_code == 422
        team = api.get("/api/v1/analytics/teams?league=KBO&season=2025").json()["items"][0]
        assert (team["team"], team["avg_velocity_kmh"]) == ("AAA", 90)
        vectors = api.get("/api/v1/analytics/vectors?league=KBO&season=2025").json()["items"]
        assert sum(row["pitch_count"] for row in vectors) == 2
        assert all(row["plate_count"] == 0 and row["avg_plate_x_cm"] is None for row in vectors)
        pg = api.get("/api/v1/pipeline/runs?league=KBO").json()["items"]
        assert len(pg) == 2 and pg[0]["inserted_count"] == pg[0]["updated_count"] == 0
        checks = api.get(f"/api/v1/pipeline/runs/{pg[0]['run_id']}/quality?league=KBO").json()["items"]
        assert next(item for item in checks if item["rule_name"] == "DQ12_pitch_type")["failed_count"] == 1
    finally:
        app.dependency_overrides.pop(get_db)

    with pytest.raises(IntegrityError) as err, pg_sessions.begin() as db:
        db.execute(text("UPDATE pitches SET pitcher_id = 910001 WHERE league='KBO'"))
    assert err.value.orig.sqlstate == "23503"


def test_coordinate_unit_requires_documented_basis():
    with pytest.raises(ValueError, match="physical positions require"):
        AuthorizedCsvManifest(
            source="synthetic-test", source_ref="synthetic", permission_ref="synthetic",
            schema_version="synthetic-v1", sequence_ref="synthetic",
            columns={name: name for name in collect.REQUIRED_COLUMNS | {"plate_x", "plate_z"}},
            position_unit="ft",
        )


def test_mlb_id_inside_surrogate_range_cannot_claim_existing_kbo_pk(pg_sessions, tmp_path, day, synthetic, batch):
    adapter = authorized_adapter()
    kbo = synthetic.assign(game_pk=1_000_000_000, pitcher=1_000_000_000)
    assert run.process_day(day, tmp_path / "kbo", batch(kbo), adapter=adapter) == "success"
    assert run.process_day(day, tmp_path / "mlb", batch(kbo)) == "success"
    with pg_sessions() as db:
        games = db.execute(text("""
            SELECT league, game_id FROM games WHERE external_id='1000000000' ORDER BY league
        """)).all()
        assert [row.league for row in games] == ["KBO", "MLB"]
        assert games[0].game_id != games[1].game_id
        assert db.scalar(text("SELECT count(*) FROM pitches")) == 4
