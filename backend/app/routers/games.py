"""경기 조회."""

from datetime import date

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy import and_, or_, select, text
from sqlalchemy.orm import Session

from ..db import get_db
from ..schemas import api as contract
from ..models.game import Game
from ..models.pitch import Pitch

from .filters import dates, page, require_in_league

router = APIRouter()


def game_result(row):
    return {
        "game_id": row.game_id, "game_date": row.game_date, "home_team": row.home_team,
        "away_team": row.away_team, "league": row.league, "source": row.source, "external_id": row.external_id,
    }


@router.get("/games", response_model=contract.Page[contract.Game])
def list_games(
    window: Annotated[dict, Depends(dates)],
    game_date: date | None = Query(None, description="경기 날짜 (YYYY-MM-DD)"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    league: contract.League = "MLB",
    pitcher_id: int | None = Query(None, gt=0, le=2_147_483_647, description="경기에 실제 투구한 투수의 내부 ID"),
    team: str | None = Query(None, min_length=1, max_length=8, description="구단 코드"),
) -> dict:
    stmt = select(Game).where(Game.league == league)
    if game_date:
        stmt = stmt.where(Game.game_date == game_date)
    if window["start"] is not None:
        stmt = stmt.where(Game.game_date >= window["start"])
    if window["end"] is not None:
        stmt = stmt.where(Game.game_date <= window["end"])
    if team is not None:
        stmt = stmt.where(or_(Game.home_team == team, Game.away_team == team))
    if pitcher_id is not None:
        pitched = select(Pitch.pitch_id).where(
            Pitch.game_id == Game.game_id,
            Pitch.pitcher_id == pitcher_id,
            Pitch.description.not_in(("automatic_ball", "automatic_strike")),
        )
        if team is not None:
            pitched = pitched.where(or_(
                and_(Pitch.inning_topbot == "Top", Game.home_team == team),
                and_(Pitch.inning_topbot == "Bot", Game.away_team == team),
            ))
        stmt = stmt.where(pitched.exists())
    stmt = stmt.order_by(Game.game_date.desc(), Game.game_id).limit(limit).offset(offset)
    rows = db.scalars(stmt).all()
    return {
        "items": [game_result(row) for row in rows],
        "limit": limit,
        "offset": offset,
    }


@router.get("/games/{game_id}", response_model=contract.Game, responses=contract.NOT_FOUND)
def get_game(
    game_id: Annotated[int, Path(gt=0, le=2_147_483_647)], db: Session = Depends(get_db),
    league: contract.League = "MLB",
) -> dict:
    return game_result(require_in_league(db, Game, game_id, league, "game"))


@router.get("/games/{game_id}/pitches", response_model=contract.Page[contract.Pitch], responses=contract.NOT_FOUND)
def game_pitches(
    game_id: Annotated[int, Path(gt=0, le=2_147_483_647)],
    pagination: Annotated[dict, Depends(page)],
    db: Annotated[Session, Depends(get_db)],
    pitch_type: Annotated[str | None, Query(max_length=8)] = None,
    league: contract.League = "MLB",
) -> dict:
    require_in_league(db, Game, game_id, league, "game")
    rows = db.execute(text("""
        SELECT p.*, t.velocity_kmh, t.spin_rate_rpm, t.plate_x_cm, t.plate_z_cm,
               b.exit_velocity_kmh, b.launch_angle_deg, b.distance_m
        FROM pitches p LEFT JOIN tracking_data t USING (pitch_id)
        LEFT JOIN batted_balls b USING (pitch_id)
        WHERE p.game_id = :game_id AND (CAST(:pitch_type AS text) IS NULL OR p.pitch_type = :pitch_type)
        ORDER BY p.at_bat_number, p.pitch_number LIMIT :limit OFFSET :offset
    """), pagination | {"game_id": game_id, "pitch_type": pitch_type}).mappings()
    return {"items": [dict(row) for row in rows], **pagination}


@router.get("/games/{game_id}/inning-summary", response_model=contract.Analysis[contract.InningSummary], responses=contract.NOT_FOUND)
def inning_summary(
    game_id: Annotated[int, Path(gt=0, le=2_147_483_647)],
    db: Annotated[Session, Depends(get_db)],
    league: contract.League = "MLB",
) -> dict:
    require_in_league(db, Game, game_id, league, "game")
    rows = db.execute(text("""
        SELECT p.inning, p.inning_topbot, COUNT(*) AS sample_count,
               COUNT(t.velocity_kmh) AS velocity_sample_count, AVG(t.velocity_kmh) AS avg_velocity_kmh
        FROM pitches p LEFT JOIN tracking_data t USING (pitch_id)
        WHERE p.game_id = :game_id AND p.description NOT IN ('automatic_ball', 'automatic_strike')
        GROUP BY p.inning, p.inning_topbot
        ORDER BY p.inning, CASE WHEN p.inning_topbot = 'Top' THEN 0 ELSE 1 END
    """), {"game_id": game_id}).mappings()
    return {"items": [dict(row) for row in rows], "measurement_policy": "Averages exclude NULL."}
