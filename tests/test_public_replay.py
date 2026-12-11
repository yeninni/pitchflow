import pytest
from fastapi.testclient import TestClient

from backend.app.config import Settings
from backend.app.public_replay import create_app


def test_public_replay_requires_approval_schema_and_https_origin():
    with pytest.raises(RuntimeError, match="REPLAY_PUBLIC_APPROVAL"):
        create_app(Settings(_env_file=None))
    with pytest.raises(RuntimeError, match="REPLAY_PUBLIC_SCHEMA"):
        create_app(Settings(_env_file=None, replay_public_approval="test", replay_public_schema="public"))
    with pytest.raises(RuntimeError, match="exact HTTPS origins"):
        create_app(Settings(
            _env_file=None, replay_public_approval="test", replay_public_schema="approved_test",
            cors_origins=["https://example.test/with-path"],
        ))


def test_only_replay_routes_and_configured_cors_are_exposed():
    settings = Settings(
        _env_file=None, replay_public_approval="test", replay_public_schema="approved_test",
        cors_origins=["https://example.test"],
    )
    with TestClient(create_app(settings)) as client:
        assert client.get("/api/v1/pipeline/runs").status_code == 404
        assert client.get("/openapi.json").status_code == 404
        assert client.post("/api/v1/ui/pitches").status_code == 405
        headers = {"Origin": "https://example.test", "Access-Control-Request-Method": "GET"}
        response = client.options("/api/v1/ui/catalog", headers=headers)
        assert response.status_code == 200
        assert response.headers["access-control-allow-origin"] == "https://example.test"
        assert client.options("/api/v1/ui/catalog", headers=headers | {"Origin": "https://other.test"}).status_code == 400
