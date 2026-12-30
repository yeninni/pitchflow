import json
from datetime import date
from pathlib import Path

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import text

from backend.app.db import get_db
from backend.app.main import app
from backend.app.services import quality_catalog as catalog
from backend.app.services.tunneling import position, time_at_depth
from etl.quality import ROW_SQL, audit_database, audit_rows, trackman_records

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="module")
def data():
    return json.loads((ROOT / "frontend/public/college-scrimmages.json").read_text())


def test_quality_rate_formula():
    assert catalog.rate(200, 5) == 97.5
    assert catalog.rate(0, 0) is None
    assert catalog.result("C02", 0, 0, "now")["status"] == "not_applicable"
    assert catalog.result("C02", 10, 1, "now")["status"] == "warn"
    assert catalog.result("U01", 10, 1, "now")["status"] == "fail"


def test_overall_skips_dimensions_without_checks():
    rows = [catalog.result("C01", 100, 10, "now"), catalog.result("U01", 100, 0, "now")]
    assert catalog.score(rows)["overall"] == pytest.approx((90 * 30 + 100 * 20) / 50)
    assert catalog.score([])["overall"] is None


def test_weights_cover_every_dimension():
    assert set(catalog.WEIGHTS) == set(catalog.DIMENSIONS) == {r["dimension"] for r in catalog.RULES}
    assert sum(catalog.WEIGHTS.values()) == 100


def test_blank_pipeline_never_claims_success():
    assert {s["status"] for s in catalog.blank_pipeline()} == {"unrecorded"}


def test_public_records_match_their_recorded_source_counts(data):
    results, issues, metrics = audit_rows(trackman_records(data), source_count=data["quality"]["rows"], executed_at="now")
    found = {r["rule_id"]: r for r in results}
    assert (found["C05"]["checked"], found["C05"]["failed"]) == (3344, data["quality"]["vector_missing"])
    assert found["U01"]["failed"] == data["quality"]["duplicates"]
    assert found["V04"]["failed"] == data["quality"]["crossing_failed"]
    assert found["F01"]["status"] == "not_applicable"
    assert metrics["totals"]["games"] == 21
    assert {i["rule_id"] for i in issues} <= {r["rule_id"] for r in results if r["failed"]}


def test_injected_faults_are_detected(data):
    rows = trackman_records(data)[:200]
    rows[3] |= {"velocity_kmh": 300.0}
    rows[4] |= {"balls": 5}
    rows[5] |= {"has_tracking": False}
    rows[6] |= {"plate_x_cm": rows[6]["plate_x_cm"] + 4}
    rows.append(rows[10])
    found = {r["rule_id"]: r["failed"] for r in audit_rows(rows, source_count=200, executed_at="now")[0]}
    assert (found["V01"], found["V03"], found["K01"], found["V04"], found["U01"], found["U02"], found["K03"]) == (1, 1, 1, 1, 1, 1, 1)


def at_fifty_feet(row):
    """Move the start of a path to the 50 ft plane used by the KBO schema."""
    if row["vy_mps"] is None:
        return row
    arc = {"origin": [row[f"release_{a}_cm"] / 100 for a in "xyz"], "velocity": [row[f"v{a}_mps"] for a in "xyz"], "acceleration": [row[f"a{a}_mps2"] for a in "xyz"]}
    time = time_at_depth(arc, 15.24)
    moved = position(arc, time)
    return row | {f"release_{a}_cm": 100 * v for a, v in zip("xyz", moved, strict=True)} | {
        f"v{a}_mps": v + acc * time for a, v, acc in zip("xyz", arc["velocity"], arc["acceleration"], strict=True)}


def load_public_rows(db, data):
    """Insert the licensed rows into an isolated schema with 2023 dates and faults added."""
    rows = [at_fifty_feet(r) for r in trackman_records(data)]
    rows[20] |= {"velocity_kmh": 300.0}
    rows[21] |= {"plate_x_cm": rows[21]["plate_x_cm"] + 4}
    ids = {key: i for i, key in enumerate(sorted({r["pitcher_id"] for r in rows} | {r["batter_id"] for r in rows}), 1)}
    db.execute(text("INSERT INTO source_profiles VALUES ('KBO','kbo-playbyplay','v0-e2cd82b06490',CAST(:d AS jsonb))"), {"d": json.dumps({"capabilities": {"vectors": True}})})
    for key, i in ids.items():
        db.execute(text("INSERT INTO players (player_id,player_name,league,source,external_id) VALUES (:i,:n,'KBO','kbo-playbyplay',:n)"), {"i": i, "n": key})
    days = {}
    for r in rows:
        day = days.setdefault(r["game_id"], date(2023, 4, r["game_id"]))
        r["game_date"] = day.isoformat()
    for game, day in days.items():
        db.execute(text("INSERT INTO games (game_id,game_date,home_team,away_team,league,source,external_id) VALUES (:g,:d,'A','B','KBO','kbo-playbyplay',:e)"), {"g": game, "d": day, "e": str(game)})
        db.execute(text("""INSERT INTO etl_runs (requested_date,started_at,ended_at,status,fetched_count,accepted_count,league,source,schema_version)
            VALUES (:d,now(),now(),'success',:n,:n,'KBO','kbo-playbyplay','v0-e2cd82b06490')"""), {"d": day, "n": sum(r["game_id"] == game for r in rows)})
    for i, r in enumerate(rows, 1):
        values = r | {"i": i, "p": ids[r["pitcher_id"]], "b": ids[r["batter_id"]]}
        db.execute(text("""INSERT INTO pitches (pitch_id,game_id,pitcher_id,batter_id,at_bat_number,pitch_number,inning,inning_topbot,pitch_type,description,league,source,source_schema_version,source_record_id)
            VALUES (:i,:game_id,:p,:b,:at_bat_number,:pitch_number,1,'Top',:pitch_type,'ball','KBO','kbo-playbyplay','v0-e2cd82b06490',:source_record_id)"""), values)
        db.execute(text("""INSERT INTO tracking_data (pitch_id,velocity_kmh,release_x_cm,release_y_cm,release_z_cm,plate_x_cm,plate_z_cm,vx_mps,vy_mps,vz_mps,ax_mps2,ay_mps2,az_mps2)
            VALUES (:i,:velocity_kmh,:release_x_cm,:release_y_cm,:release_z_cm,:plate_x_cm,:plate_z_cm,:vx_mps,:vy_mps,:vz_mps,:ax_mps2,:ay_mps2,:az_mps2)"""), values)
        db.execute(text("INSERT INTO pitch_context (pitch_id,balls,strikes,source_sha256) VALUES (:i,:balls,:strikes,'test')"), values)
    return rows, ids


def test_sql_and_python_rules_agree_and_api_serves_them(pg_sessions, data):
    with pg_sessions.begin() as db:
        rows, ids = load_public_rows(db, data)
        audit_database(db, "KBO")
    expected = {r["rule_id"]: (r["checked"], r["failed"]) for r in audit_rows(rows, source_count=len(rows), executed_at="now")[0]}

    def session():
        with pg_sessions() as db:
            yield db

    app.dependency_overrides[get_db] = session
    try:
        client = TestClient(app)
        api = lambda path, **q: client.get(f"/api/v1{path}", params={"league": "KBO"} | q)  # noqa: E731
        actual = {r["rule_id"]: r for r in api("/quality/results").json()["items"]}
        for rule in (*ROW_SQL, "K03"):
            assert (actual[rule]["checked"], actual[rule]["failed"]) == expected[rule], rule
        assert (actual["F01"]["checked"], actual["F01"]["failed"], actual["F02"]["failed"]) == (21, 0, 0)
        overview = api("/quality/overview").json()
        assert overview["totals"]["pitches"] == 3344 and overview["totals"]["reconstructable"] == 3338
        assert len(api("/quality/issues", rule_id="V01").json()["items"]) == 1
        assert {s["status"] for s in api("/quality/pipeline").json()["items"]} == {"unrecorded"}
        assert len(api("/quality/history").json()["items"]) == 1
        assert api("/quality/overview", league="MLB").status_code == 404

        busiest = max(ids, key=lambda k: sum(r["pitcher_id"] == k for r in rows))
        player, total = ids[busiest], sum(r["pitcher_id"] == busiest for r in rows)
        assert api("/players/search", season=2023, q=busiest).json()["items"][0]["pitch_count"] == total
        assert sum(t["count"] for t in api(f"/players/{player}/pitch-types", season=2023).json()["items"]) == total
        assert api(f"/players/{player}/scouting-report", season=2023).json()["player"]["pitches"] == total
        for section in ("pitch-location", "situational-stats", "performance-trend"):
            assert api(f"/players/{player}/{section}", season=2023).json()["data"]
        tunnel = api(f"/players/{player}/tunneling", season=2023, types="FB,SL")
        assert tunnel.status_code == 200, tunnel.text
        tunnel = tunnel.json()
        assert {g["type"] for g in tunnel["groups"]} == {"FB", "SL"}
        assert sum(g["count"] for g in tunnel["groups"]) > 50
        assert tunnel["pairs"][0]["tunnel_distance_cm"] > 0
        assert api(f"/players/{player}/tunneling", season=2023, types="A,B,C,D,E").status_code == 422
        assert api(f"/players/{player}/scouting-report", season=2024).status_code == 404
    finally:
        app.dependency_overrides.clear()


def test_audit_changes_no_source_rows_and_can_repeat(pg_sessions, data):
    with pg_sessions.begin() as db:
        load_public_rows(db, data)
    totals = "SELECT (SELECT count(*) FROM pitches),(SELECT count(*) FROM tracking_data),(SELECT count(*) FROM etl_runs)"
    with pg_sessions() as db:
        before = db.execute(text(totals)).one()
    for _ in range(2):
        with pg_sessions.begin() as db:
            audit_database(db, "KBO")
    with pg_sessions() as db:
        assert db.execute(text(totals)).one() == before
        assert db.scalar(text("SELECT count(DISTINCT audit_id) FROM data_quality_results")) == 2
