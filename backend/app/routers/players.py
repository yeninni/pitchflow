"""선수 조회·집계."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy import or_, select, text
from sqlalchemy.orm import Session

from ..db import get_db
from ..schemas import api as contract
from ..models.player import Player

from .filters import DATES_SQL, dates, page, reject_end, require_in_league

router = APIRouter()


def player_result(row):
    return {
        "player_id": row.player_id, "player_name": row.player_name, "bats": row.bats,
        "throws": row.throws, "league": row.league, "source": row.source, "external_id": row.external_id,
    }


@router.get("/players", response_model=contract.Page[contract.Player])
def list_players(
    q: str | None = Query(None, max_length=120, description="선수 ID 또는 이름 검색어"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    league: contract.League = "MLB",
) -> dict:
    stmt = select(Player).where(Player.league == league)
    if q:
        if q.isascii() and q.isdecimal() and len(q) <= 10 and int(q) <= 2_147_483_647:
            stmt = stmt.where(or_(Player.player_id == int(q), Player.external_id == q))
        else:
            stmt = stmt.where(or_(Player.external_id == q, Player.player_name.icontains(q, autoescape=True)))
    stmt = stmt.order_by(Player.player_id).limit(limit).offset(offset)
    rows = db.scalars(stmt).all()
    return {
        "items": [player_result(row) for row in rows],
        "limit": limit,
        "offset": offset,
    }


@router.get("/players/{player_id}", response_model=contract.Player, responses=contract.NOT_FOUND)
def get_player(
    player_id: Annotated[int, Path(gt=0, le=2_147_483_647)], db: Session = Depends(get_db),
    league: contract.League = "MLB",
) -> dict:
    return player_result(require_in_league(db, Player, player_id, league, "player"))


def summarize_pitcher(db, player_id, window, statement, league):
    require_in_league(db, Player, player_id, league, "player")
    params = window | {"player_id": player_id}
    return [dict(row) for row in db.execute(text(statement), params).mappings()]


PITCHER_SCOPE = f"""
    FROM pitches p JOIN games g USING (game_id)
    JOIN tracking_data t USING (pitch_id)
    LEFT JOIN source_profiles sp ON (p.league, p.source, p.source_schema_version)
        = (sp.league, sp.source, sp.schema_version)
    WHERE p.pitcher_id = :player_id
      AND p.description NOT IN ('automatic_ball', 'automatic_strike')
      AND {DATES_SQL}
"""


@router.get("/players/{player_id}/pitch-summary", response_model=contract.Analysis[contract.PitchTypeSummary], responses=contract.NOT_FOUND)
def pitch_summary(
    player_id: Annotated[int, Path(gt=0, le=2_147_483_647)],
    window: Annotated[dict, Depends(dates)],
    db: Annotated[Session, Depends(get_db)],
    league: contract.League = "MLB",
) -> dict:
    rows = summarize_pitcher(db, player_id, window, f"""
        SELECT p.pitch_type, COUNT(*) AS sample_count,
               COUNT(t.velocity_kmh) AS velocity_sample_count, AVG(t.velocity_kmh) AS avg_velocity_kmh,
               COUNT(t.spin_rate_rpm) AS spin_sample_count, AVG(t.spin_rate_rpm) AS avg_spin_rpm,
               ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (), 2) AS pitch_pct
        {PITCHER_SCOPE}
        GROUP BY p.pitch_type ORDER BY sample_count DESC, p.pitch_type
    """, league)
    return {"items": rows, "measurement_policy": "Averages exclude NULL per metric."}


@router.get("/players/{player_id}/movement", response_model=contract.Analysis[contract.Movement], responses=contract.NOT_FOUND)
def movement(
    player_id: Annotated[int, Path(gt=0, le=2_147_483_647)],
    window: Annotated[dict, Depends(dates)],
    db: Annotated[Session, Depends(get_db)],
    league: contract.League = "MLB",
) -> dict:
    rows = summarize_pitcher(db, player_id, window, f"""
        SELECT p.pitch_type, COUNT(*) AS sample_count,
               COUNT(t.movement_x_cm) AS x_sample_count, AVG(t.movement_x_cm) AS avg_x_cm,
               COUNT(t.movement_z_cm) AS z_sample_count, AVG(t.movement_z_cm) AS avg_z_cm
        {PITCHER_SCOPE}
        GROUP BY p.pitch_type ORDER BY sample_count DESC, p.pitch_type
    """, league)
    return {"items": rows, "measurement_policy": "Averages exclude NULL per metric."}


@router.get("/players/{player_id}/locations", response_model=contract.Locations, responses=contract.NOT_FOUND)
def locations(
    player_id: Annotated[int, Path(gt=0, le=2_147_483_647)],
    start: date,
    end: date,
    db: Annotated[Session, Depends(get_db)],
    pagination: Annotated[dict, Depends(page)],
    league: contract.League = "MLB",
) -> dict:
    window = dates(start, end)
    if (end - start).days > 30:
        reject_end("locations supports at most 31 calendar days")
    rows = summarize_pitcher(db, player_id, window | pagination, f"""
        SELECT p.pitch_id, p.pitch_type, g.game_date,
               CASE WHEN p.source='statcast' THEN CASE WHEN g.game_date < DATE '2026-01-01'
                      THEN 'front' ELSE 'middle' END
                    WHEN p.source='kbo-playbyplay' THEN CASE WHEN g.game_date < DATE '2024-01-01'
                      THEN 'front' ELSE 'middle' END
                    ELSE sp.definition->>'plate_reference' END AS plate_reference,
               sp.definition->>'plate_z_method' AS plate_z_method,
               t.plate_x_cm, t.plate_z_cm, t.zone_top_cm, t.zone_bottom_cm
        {PITCHER_SCOPE} AND t.plate_x_cm IS NOT NULL AND t.plate_z_cm IS NOT NULL
        ORDER BY g.game_date, p.game_id, p.at_bat_number, p.pitch_number
        LIMIT :limit OFFSET :offset
    """, league)
    return {"items": rows, **pagination, "measurement_policy": "Both plate coordinates must be present."}
