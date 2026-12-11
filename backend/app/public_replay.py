"""Restricted HTTPS deployment entry point. The published schema contains approved rows only."""

from contextlib import asynccontextmanager
import re
from urllib.parse import urlsplit

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from .config import Settings, get_settings
from .db import get_db
from .routers import analytics, games, players, ui

REPLAY_ROUTES = {
    "/ui/catalog", "/analytics/teams", "/analytics/pitchers", "/games",
    "/players/{player_id}/pitch-summary", "/ui/pitches", "/pitches/{pitch_id}/trajectory",
}


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    schema = settings.replay_public_schema
    if not settings.replay_public_approval.strip():
        raise RuntimeError("REPLAY_PUBLIC_APPROVAL must identify the publication approval")
    if not re.fullmatch(r"[a-z][a-z0-9_]{0,62}", schema) or schema == "public" or schema.startswith("pg_"):
        raise RuntimeError("REPLAY_PUBLIC_SCHEMA must name a dedicated approved schema")
    for origin in settings.cors_origins:
        url = urlsplit(origin)
        if url.scheme != "https" or not url.hostname or url.username or url.password or url.path or url.query or url.fragment:
            raise RuntimeError("CORS_ORIGINS must contain exact HTTPS origins")
    if not settings.cors_origins:
        raise RuntimeError("CORS_ORIGINS must contain the Pages origin")

    engine = create_engine(
        settings.database_url,
        connect_args={"options": f"-c search_path={schema},pg_temp -c default_transaction_read_only=on -c statement_timeout=12000"},
        pool_pre_ping=True,
    )
    session_factory = sessionmaker(bind=engine)

    def approved_db():
        with session_factory() as session:
            yield session

    @asynccontextmanager
    async def lifespan(_app):
        try:
            yield
        finally:
            engine.dispose()

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
    app.dependency_overrides[get_db] = approved_db
    app.add_middleware(
        CORSMiddleware, allow_origins=settings.cors_origins, allow_methods=["GET"],
        allow_headers=["Accept"], allow_credentials=False,
    )
    routes = [route for module in (ui, analytics, games, players) for route in module.router.routes
              if route.path in REPLAY_ROUTES and route.methods == {"GET"}]
    app.include_router(APIRouter(routes=routes), prefix="/api/v1")
    return app
