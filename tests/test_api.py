"""API 응답 테스트. DB 가 필요하므로 RUN_DB_TESTS=1 일 때만 실행한다."""

import os

import pytest

pytestmark = pytest.mark.skipif(
    os.getenv("RUN_DB_TESTS") != "1", reason="DB 통합 테스트는 RUN_DB_TESTS=1 일 때만 실행"
)


def test_health_and_overview():
    from backend.app.main import app

    client = TestClient(app)
    r = client.get("/api/v1/health")
    assert r.status_code == 200
    assert "database" in r.json()

    r = client.get("/api/v1/overview")
    assert r.status_code == 200
    assert "pitch_count" in r.json()


def test_unknown_player_returns_404():
    from backend.app.main import app

    client = TestClient(app)
    r = client.get("/api/v1/players/987654321")
    assert r.status_code == 404
