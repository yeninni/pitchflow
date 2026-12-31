"""FastAPI 진입점."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.responses import JSONResponse

from .config import get_settings

from .routers import analytics, games, health, overview, pipeline, players, quality, scouting, ui

app = FastAPI(
    title="PITCHFLOW API",
    description="KBO와 MLB의 야구 투구 및 트래킹 분석 API",
    version="0.1.0",
)

settings = get_settings()
if settings.cors_origins:
    app.add_middleware(
        CORSMiddleware, allow_origins=settings.cors_origins, allow_methods=["GET"],
        allow_headers=["Accept"], allow_credentials=False,
    )

if settings.public_ui_only:
    @app.middleware("http")
    async def hide_quarantined_details(request, call_next):
        if request.url.path.rstrip("/").endswith("/rejected"):
            return JSONResponse(status_code=404, content={"detail": "Not Found"})
        return await call_next(request)

app.include_router(health.router, prefix="/api/v1", tags=["health"])
app.include_router(overview.router, prefix="/api/v1", tags=["overview"])
app.include_router(scouting.router, prefix="/api/v1", tags=["scouting"])
app.include_router(players.router, prefix="/api/v1", tags=["players"])
app.include_router(games.router, prefix="/api/v1", tags=["games"])
app.include_router(pipeline.router, prefix="/api/v1", tags=["pipeline"])
app.include_router(analytics.router, prefix="/api/v1", tags=["analytics"])
app.include_router(ui.router, prefix="/api/v1", tags=["ui"])
app.include_router(quality.router, prefix="/api/v1", tags=["quality"])
