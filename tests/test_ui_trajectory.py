"""Trajectory physics unit checks and opt-in real PostgreSQL parity."""

from datetime import date
import os

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from backend.app.db import engine
from backend.app.main import app
from backend.app.services.trajectory import FEET_TO_M, KBO_SCHEMA, flight_time, reconstruct


def test_constant_velocity_plate_crossing_and_invalid_solutions():
    assert flight_time(15.24, -38.1, 0, 0) == pytest.approx(0.4)
    assert flight_time(15.24, 38.1, 0, 0) is None
    assert flight_time(15.24, -1, 10, 0) is None
    assert flight_time(0.2, -38, 0, 0.3) is None


def test_unverified_source_and_bad_measurements_are_rejected():
    inputs = {
        "source": "kbo-playbyplay", "source_schema_version": KBO_SCHEMA, "game_date": date(2026, 9, 1),
        "release_x_cm": 10, "release_y_cm": 1524, "release_z_cm": 180,
        "vx_mps": 0, "vy_mps": -40, "vz_mps": 0, "ax_mps2": 0, "ay_mps2": 0, "az_mps2": -5,
        "plate_x_cm": 10, "plate_z_cm": None,
    }
    assert reconstruct(inputs)["status"] == "ready"
    for override in ({"ay_mps2": float("inf")}, {"vx_mps": None}, {"az_mps2": 1}, {"plate_x_cm": 30},
                     {"release_y_cm": 1450}, {"source": "statcast"}, {"source_schema_version": "unverified"}):
        assert reconstruct(inputs | override)["status"] == "unavailable"


@pytest.fixture
def real_client():
    if not os.getenv("KBO_REAL_DIR"):
        pytest.skip("KBO_REAL_DIR enables parity testing against the loaded real dataset")
    return TestClient(app)


@pytest.mark.parametrize("year,reference,start_ft", [(2023, "front", 50), (2025, "middle", 50), (2026, "middle", 55)])
def test_real_pitch_matches_plate_geometry_and_sql(real_client, year, reference, start_ft):
    with engine.begin() as conn:
        pitch_id = conn.scalar(text("""
            SELECT p.pitch_id FROM games g JOIN pitches p USING(game_id) JOIN tracking_data t USING(pitch_id)
            WHERE g.league='KBO' AND EXTRACT(YEAR FROM g.game_date)=:year
              AND t.release_y_cm=:y AND t.az_mps2<0 AND t.plate_x_cm IS NOT NULL
            LIMIT 1
        """), {"year": year, "y": round(start_ft * FEET_TO_M * 100, 3)})
    response = real_client.get(f"/api/v1/pitches/{pitch_id}/trajectory")
    assert response.status_code == 200
    result = response.json()
    arc = result["trajectory"]
    assert arc["status"] == "ready"
    assert len(arc["points"]) == 41
    assert arc["plane"] == reference
    assert arc["source_plate_z_plane"] == "middle"
    first, last = arc["points"][0], arc["points"][-1]
    assert first["time_s"] == 0
    assert first["y_m"] == pytest.approx(start_ft * FEET_TO_M)
    assert last["time_s"] == pytest.approx(arc["duration_s"])
    assert last["y_m"] == pytest.approx(arc["plane_y_m"])
    assert last["x_m"] == pytest.approx(result["pitch"]["plate_x_cm"] / 100, abs=0.001)
    if year == 2023:
        assert last["z_m"] != pytest.approx(arc["source_plate_z_m"], abs=0.001)
    assert real_client.get(f"/api/v1/pitches/{pitch_id}/trajectory?league=MLB").status_code == 404


def test_real_overview_matchup_and_context(real_client):
    overview = real_client.get("/api/v1/ui/overview", params={"season": 2026, "team": "HH"})
    assert overview.status_code == 200
    uid = real_client.get("/api/v1/ui/catalog").json()["items"][0]
    assert uid["season"] == 2026
    with engine.begin() as conn:
        totals = conn.execute(text("""
            SELECT count(*) AS pitches, count(DISTINCT game_id) AS games
            FROM pitches JOIN games USING (game_id, league, source)
            WHERE league='KBO' AND game_date BETWEEN '2026-01-01' AND '2026-12-31'
              AND (CASE WHEN inning_topbot='Top' THEN home_team ELSE away_team END)='HH'
        """)).one()
        last_game = conn.execute(text("""
            SELECT p.pitch_id, p.game_id,p.pitcher_id,p.batter_id
            FROM games g JOIN pitches p USING (game_id)
            WHERE g.league='KBO' AND g.game_date=:date ORDER BY p.pitch_id LIMIT 1
        """), {"date": uid["latest_date"]}).mappings().one()
        expected_pa_outcomes = conn.scalar(text("""
             SELECT COUNT(*) FROM pitches p JOIN games g USING (game_id)
             WHERE g.league='KBO' AND p.pitcher_id=:pitcher AND p.batter_id=:batter
             AND g.game_date BETWEEN '2026-01-01' AND '2026-12-31' AND p.events IS NOT NULL
        """), {"pitcher": last_game.pitcher_id, "batter": last_game.batter_id})
    metrics = overview.json()["metrics"]
    assert (metrics["pitch_count"], metrics["game_count"]) == tuple(totals)
    page = real_client.get("/api/v1/ui/pitches", params={
        "game_id": last_game.game_id, "season": 2026, "inning": 1, "sort": "velocity", "limit": 5,
    }).json()["items"]
    assert page and all(row["inning"] == 1 for row in page)
    speeds = [row["velocity_kmh"] for row in page if row["velocity_kmh"] is not None]
    assert speeds == sorted(speeds, reverse=True)
    context = real_client.get("/api/v1/ui/game-context", params={"game_id": last_game.game_id}).json()
    assert context["home_score"] is not None and context["away_score"] is not None
    matchup = real_client.get("/api/v1/ui/matchup", params={
        "season": 2026, "pitcher_id": last_game.pitcher_id, "batter_id": last_game.batter_id,
    }).json()
    assert matchup["summary"]["pa"] + matchup["summary"]["unclassified_pa"] == expected_pa_outcomes
    assert matchup["summary"]["hits"] <= matchup["summary"]["at_bats"] <= matchup["summary"]["pa"]
    assert matchup["summary"]["whiffs"] <= matchup["summary"]["swings"]
    assert matchup["counts"]
    data = real_client.get("/api/v1/ui/data?league=KBO").json()
    record = next(row for row in data["reconciliation"] if row["source"] == "kbo-playbyplay")
    assert (record["fetched"], record["accepted"], record["non_pitch"]) == (882837, 882451, 386)


def test_replay_filters_and_selected_metadata_match_postgresql(real_client):
    with engine.connect() as conn:
        expected = conn.execute(text("""
            SELECT p.pitch_id,p.pitcher_id,g.game_id,g.game_date,g.home_team,g.away_team,c.balls,c.strikes,
                   pitcher.player_name AS pitcher_name,batter.player_name AS batter_name
            FROM pitches p JOIN games g USING (game_id) JOIN tracking_data t USING (pitch_id)
            LEFT JOIN pitch_context c USING (pitch_id)
            JOIN players pitcher ON pitcher.player_id=p.pitcher_id
            JOIN players batter ON batter.player_id=p.batter_id
            WHERE p.league='KBO' AND p.inning_topbot='Top' AND g.home_team='HH'
              AND g.game_date >= DATE '2026-01-01' AND t.release_y_cm IS NOT NULL
            ORDER BY g.game_date DESC,p.game_id,p.at_bat_number,p.pitch_number LIMIT 1
        """)).mappings().one()
    params = {"league": "KBO", "season": 2026, "game_date": expected["game_date"], "pitcher_id": expected["pitcher_id"]}
    game_params = {key: params[key] for key in ("league", "game_date", "pitcher_id")}
    games = real_client.get("/api/v1/games", params=game_params | {"team": expected["home_team"]})
    assert games.status_code == 200
    assert expected["game_id"] in {game["game_id"] for game in games.json()["items"]}
    opposing_games = real_client.get("/api/v1/games", params=game_params | {"team": expected["away_team"]}).json()["items"]
    assert expected["game_id"] not in {game["game_id"] for game in opposing_games}
    assert real_client.get("/api/v1/games", params={"league": "MLB", "pitcher_id": expected["pitcher_id"]}).json()["items"] == []
    response = real_client.get("/api/v1/ui/pitches", params=params | {"team": expected["home_team"]})
    assert response.status_code == 200
    rows = response.json()["items"]
    assert rows and all(row["game_date"] == str(expected["game_date"]) and row["home_team"] == "HH" for row in rows)
    assert real_client.get("/api/v1/ui/pitches", params=params | {"team": "NO_TEAM"}).json()["items"] == []
    reply = real_client.get(f"/api/v1/pitches/{expected['pitch_id']}/trajectory", params={"league": "KBO"}).json()
    pitch = reply["pitch"]
    assert pitch["league"] == "KBO"
    assert pitch["pitcher_team"] == expected["home_team"] and pitch["opponent_team"] == expected["away_team"]
    for field in ("balls", "strikes", "pitcher_name", "batter_name"):
        assert pitch[field] == expected[field]
    assert next(row for row in rows if row["pitch_id"] == pitch["pitch_id"])["replay_candidate"] is True
    assert reply["trajectory"]["status"] == "ready"


def test_mlb_metadata_remains_available_with_unsupported_replay(real_client):
    season = real_client.get("/api/v1/ui/catalog", params={"league": "MLB"}).json()["items"][0]["season"]
    game = real_client.get("/api/v1/games", params={"league": "MLB", "limit": 1}).json()["items"][0]
    rows = real_client.get("/api/v1/ui/pitches", params={
        "league": "MLB", "season": season, "game_id": game["game_id"], "limit": 1,
    }).json()["items"]
    row = rows[0]
    assert row["replay_candidate"] is False
    reply = real_client.get(f"/api/v1/pitches/{row['pitch_id']}/trajectory", params={"league": "MLB"}).json()
    assert reply["trajectory"]["status"] == "unavailable"
    assert reply["pitch"]["league"] == "MLB"
    assert reply["pitch"]["pitcher_team"] in (game["home_team"], game["away_team"])
    assert reply["pitch"]["balls"] == row["balls"]
