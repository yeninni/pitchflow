"""FastAPI 진입점."""

from fastapi import FastAPI

from .routers import games, health, overview, pipeline, players

app = FastAPI(
    title="BEARS DATA LAB API",
    description="MLB Statcast 트래킹 데이터 조회·집계 API (개인 포트폴리오)",
    version="0.1.0",
)

app.include_router(health.router, prefix="/api/v1", tags=["health"])
app.include_router(overview.router, prefix="/api/v1", tags=["overview"])
app.include_router(players.router, prefix="/api/v1", tags=["players"])
app.include_router(games.router, prefix="/api/v1", tags=["games"])
app.include_router(pipeline.router, prefix="/api/v1", tags=["pipeline"])
