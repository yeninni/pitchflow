"""경기 조회."""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models.game import Game

router = APIRouter()


@router.get("/games")
def list_games(
    game_date: date | None = Query(None, description="경기 날짜 (YYYY-MM-DD)"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    stmt = select(Game)
    if game_date:
        stmt = stmt.where(Game.game_date == game_date)
    stmt = stmt.order_by(Game.game_date.desc()).limit(limit).offset(offset)
    rows = db.scalars(stmt).all()
    return {
        "items": [
            {
                "game_id": r.game_id,
                "game_date": r.game_date.isoformat(),
                "home_team": r.home_team,
                "away_team": r.away_team,
            }
            for r in rows
        ],
        "limit": limit,
        "offset": offset,
    }


@router.get("/games/{game_id}")
def get_game(game_id: int, db: Session = Depends(get_db)) -> dict:
    row = db.get(Game, game_id)
    if row is None:
        raise HTTPException(status_code=404, detail="game not found")
    return {
        "game_id": row.game_id,
        "game_date": row.game_date.isoformat(),
        "home_team": row.home_team,
        "away_team": row.away_team,
    }
