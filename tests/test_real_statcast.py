"""Reconcile real April 1–7, 2025 exports with the local database when supplied."""

import os
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from backend.app.db import engine
from backend.app.main import app
from etl.transform import BATTED, MEASUREMENTS, PITCH_KEY, standardize

EXPORT_DIR = os.getenv("STATCAST_REAL_DIR")
pytestmark = pytest.mark.skipif(not EXPORT_DIR, reason="set STATCAST_REAL_DIR after the real CSV load")


def test_real_csv_postgres_and_api_agree():
    names = ["statcast-2025-04-01.csv", "statcast-2025-04-02_04.csv", "statcast-2025-04-05_07.csv"]
    raw = pd.concat([pd.read_csv(Path(EXPORT_DIR) / name, low_memory=False) for name in names], ignore_index=True)
    expected = standardize(raw).sort_values(PITCH_KEY).reset_index(drop=True)
    with engine.connect() as conn:
        day_rows = pd.read_sql(text("""
            SELECT p.game_id, p.at_bat_number, p.pitch_number, p.pitcher_id, p.batter_id,
                   t.velocity_kmh, t.spin_rate_rpm, t.release_x_cm, t.release_z_cm, t.plate_x_cm, t.plate_z_cm,
                   t.movement_x_cm, t.movement_z_cm, t.zone_top_cm, t.zone_bottom_cm,
                   b.pitch_id IS NOT NULL AS is_batted_ball, b.exit_velocity_kmh, b.launch_angle_deg, b.distance_m
            FROM pitches p JOIN games g USING (game_id) JOIN tracking_data t USING (pitch_id)
            LEFT JOIN batted_balls b USING (pitch_id)
            WHERE g.league = 'MLB' AND g.game_date BETWEEN DATE '2025-04-01' AND DATE '2025-04-07'
            ORDER BY p.game_id, p.at_bat_number, p.pitch_number
        """), conn)
    assert len(day_rows) == len(raw)
    assert not expected.duplicated(PITCH_KEY).any()
    for col in PITCH_KEY + ["pitcher_id", "batter_id", "is_batted_ball"]:
        np.testing.assert_array_equal(day_rows[col], expected[col])
    for col in MEASUREMENTS:
        values = expected[col].where(expected.is_batted_ball) if col in BATTED else expected[col]
        np.testing.assert_allclose(day_rows[col], values, rtol=0, atol=0.0050000001, equal_nan=True)

    client = TestClient(app)
    response = client.get("/api/v1/overview", params={"start": "2025-04-01", "end": "2025-04-07"})
    assert response.status_code == 200
    result = response.json()
    assert result["pitch_record_count"] == len(raw)
    assert result["pitch_count"] == (~raw.description.isin(["automatic_ball", "automatic_strike"])).sum()
    assert result["game_count"] == raw.game_pk.nunique()
    assert result["player_count"] == pd.concat([raw.pitcher, raw.batter]).nunique()
    assert {d["game_date"]: d["accepted_count"] for d in result["daily"]} == raw.groupby("game_date").size().to_dict()
