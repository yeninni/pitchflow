"""선수 조회·집계."""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models.player import Player

router = APIRouter()


@router.get("/players")
def list_players(
    q: str | None = Query(None, description="이름 검색어"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    stmt = select(Player)
    if q:
        stmt = stmt.where(Player.player_name.ilike(f"%{q}%"))
    stmt = stmt.order_by(Player.player_id).limit(limit).offset(offset)
    rows = db.scalars(stmt).all()
    return {
        "items": [
            {
                "player_id": r.player_id,
                "player_name": r.player_name,
                "bats": r.bats,
                "throws": r.throws,
            }
            for r in rows
        ],
        "limit": limit,
        "offset": offset,
    }


@router.get("/players/{player_id}")
def get_player(player_id: int, db: Session = Depends(get_db)) -> dict:
    row = db.get(Player, player_id)
    if row is None:
        raise HTTPException(status_code=404, detail="player not found")
    return {
        "player_id": row.player_id,
        "player_name": row.player_name,
        "bats": row.bats,
        "throws": row.throws,
    }
