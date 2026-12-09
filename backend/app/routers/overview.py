"""전체 적재 현황."""

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models.pitch import Pitch
from ..models.player import Player

router = APIRouter()


@router.get("/overview")
def overview(db: Session = Depends(get_db)) -> dict:
    pitch_count = db.scalar(select(func.count()).select_from(Pitch)) or 0
    player_count = db.scalar(select(func.count()).select_from(Player)) or 0
    return {
        "pitch_count": pitch_count,
        "player_count": player_count,
    }
