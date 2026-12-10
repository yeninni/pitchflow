from fastapi.testclient import TestClient
import pytest

from backend.app.db import get_db
from backend.app.main import app
from etl.run import process_day


@pytest.fixture
def client(pg_sessions, tmp_path, day, synthetic, batch):
    process_day(day, tmp_path, batch(synthetic))

    def db():
        with pg_sessions() as session:
            yield session

    app.dependency_overrides[get_db] = db
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.pop(get_db)


@pytest.mark.parametrize("path", [
    "/health", "/overview", "/players", "/players/910001",
    "/players/910001/pitch-summary", "/players/910001/movement",
    "/players/910001/locations?start=2025-04-01&end=2025-04-01",
    "/games", "/games/990001", "/games/990001/pitches",
    "/games/990001/inning-summary", "/pipeline/runs", "/pipeline/runs/1",
    "/pipeline/runs/1/quality", "/pipeline/runs/1/rejected",
])
def test_contract_paths(client, path):
    response = client.get("/api/v1" + path)
    assert response.status_code == 200
    assert isinstance(response.json(), dict)


def test_aggregates_use_standard_units_and_sample_counts(client):
    summary = client.get("/api/v1/overview").json()
    assert (summary["pitch_count"], summary["game_count"], summary["quality_pass_pct"]) == (2, 1, 100)
    assert summary["daily"][0]["accepted_count"] == 2
    pitches = client.get("/api/v1/players/910001/pitch-summary").json()["items"]
    assert pitches[0]["avg_velocity_kmh"] == pytest.approx(160.93)
    assert pitches[0]["velocity_sample_count"] == 1
    assert pitches[0]["pitch_pct"] == 50
    assert client.get("/api/v1/games/990001/pitches?limit=1&offset=1").json()["items"][0]["pitch_number"] == 2
    empty = client.get("/api/v1/overview?start=2025-05-01").json()
    assert empty["pitch_count"] == 0 and empty["quality_pass_pct"] is None


@pytest.mark.parametrize(("path", "status"), [
    ("/players/1", 404), ("/games/1", 404), ("/pipeline/runs/99/quality", 404),
    ("/players/-1", 422), ("/games?limit=201", 422),
    ("/overview?start=2025-04-02&end=2025-04-01", 422),
    ("/players/910001/locations?start=2025-04-01&end=2025-06-01", 422),
])
def test_errors(client, path, status):
    assert client.get("/api/v1" + path).status_code == status
