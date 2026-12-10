"""Opt-in real KBO archive and database parity checks."""

from datetime import date
import os
from pathlib import Path

from fastapi.testclient import TestClient
import pandas as pd
import pytest
from sqlalchemy import text

from backend.app.db import engine
from backend.app.main import app
from etl.adapters.kbo_playbyplay import KboPlayByPlay

EXPORT_DIR = os.getenv("KBO_REAL_DIR")
pytestmark = pytest.mark.skipif(not EXPORT_DIR, reason="set KBO_REAL_DIR after importing the pinned four seasons")


def test_kbo_annual_totals_and_vector_units():
    client = TestClient(app)
    response = client.get("/api/v1/analytics/seasons?league=KBO")
    assert response.status_code == 200
    assert {row["season"]: (row["game_count"], row["pitch_count"]) for row in response.json()["items"]} == {
        2023: (720, 219839), 2024: (720, 223233), 2025: (720, 217849), 2026: (720, 221530),
    }
    for year, reference in [(2023, "front"), (2025, "middle")]:
        series = client.get("/api/v1/analytics/vectors", params={"league": "KBO", "season": year})
        assert series.status_code == 200
        assert {row["plate_reference"] for row in series.json()["items"]} == {reference}
        assert {row["plate_z_method"] for row in series.json()["items"]} == {"derived_from_trajectory"}

    groups = client.get("/api/v1/analytics/vectors?league=KBO&season=2026").json()["items"]
    assert {row["tracking_reference_y_cm"] for row in groups} == {1524.0, 1676.4, None}
    assert sum(row["pitch_count"] for row in groups if row["tracking_reference_y_cm"] == 1676.4) == 91282

    adapter = KboPlayByPlay()
    day = date(2025, 3, 22)
    batch = adapter.read_exports([Path(EXPORT_DIR) / "kbo_pbp_2025.parquet"], day, day)[day]
    expected = batch.frame.dropna(subset=["vx0"]).iloc[0]
    with engine.connect() as db:
        actual = db.execute(text("""
            SELECT t.*, g.external_id FROM tracking_data t JOIN pitches p USING (pitch_id)
            JOIN games g USING (game_id)
            WHERE g.league='KBO' AND g.external_id=:game AND p.at_bat_number=:pa AND p.pitch_number=:pitch
        """), {"game": expected.game_pk, "pa": int(expected.at_bat_number),
                "pitch": int(expected.pitch_number)}).mappings().one()
    assert float(actual["velocity_kmh"]) == expected.release_speed_kmh
    assert float(actual["plate_z_cm"]) == pytest.approx(expected.plate_z * 30.48, abs=.00501)
    assert float(actual["release_y_cm"]) == pytest.approx(expected.release_pos_y * 30.48, abs=.00051)
    assert float(actual["vx_mps"]) == pytest.approx(expected.vx0 * .3048, abs=.00051)
    assert float(actual["az_mps2"]) == pytest.approx(expected.az * .3048, abs=.00051)
    assert actual["spin_rate_rpm"] is None


def test_kbo_source_aggregate_and_team_counts_match():
    source = pd.read_parquet(Path(EXPORT_DIR) / "kbo_pbp_2025.parquet",
                             columns=["inning_topbot", "home_team", "away_team", "pitch_number"])
    source = source[source.pitch_number.gt(0)]
    expected = source.home_team.where(source.inning_topbot.eq("top"), source.away_team).value_counts().to_dict()
    response = TestClient(app).get("/api/v1/analytics/teams?league=KBO&season=2025")
    assert response.status_code == 200
    assert {row["team"]: row["pitch_count"] for row in response.json()["items"]} == expected
