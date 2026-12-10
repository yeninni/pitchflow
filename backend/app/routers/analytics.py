"""Season, fielding-team, pitcher and tracking summaries on accepted pitches."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..db import get_db
from ..models.player import Player
from ..schemas import api as contract
from .filters import require_in_league

router = APIRouter()
League = contract.League
Season = Annotated[int, Query(ge=1871, le=9998)]
Team = Annotated[str | None, Query(min_length=1, max_length=8)]
PlayerId = Annotated[int | None, Query(gt=0, le=2_147_483_647)]

PITCH_SCOPE = """
    FROM games g JOIN pitches p USING (game_id)
    LEFT JOIN tracking_data t USING (pitch_id)
    WHERE g.league=:league AND p.description NOT IN ('automatic_ball','automatic_strike')
"""
DATE_SCOPE = "g.game_date >= :start AND g.game_date < :end"
FIELDING_TEAM = "CASE WHEN p.inning_topbot='Top' THEN g.home_team ELSE g.away_team END"
VELOCITY = "COUNT(t.velocity_kmh) AS velocity_sample_count, AVG(t.velocity_kmh) AS avg_velocity_kmh"
PLATE_REFERENCE = """
    CASE WHEN p.source='statcast' THEN CASE WHEN g.game_date < DATE '2026-01-01' THEN 'front' ELSE 'middle' END
         WHEN p.source='kbo-playbyplay' THEN CASE WHEN g.game_date < DATE '2024-01-01' THEN 'front' ELSE 'middle' END
         ELSE sp.definition->>'plate_reference' END
"""


def season_window(league, season):
    return {"league": league, "start": date(season, 1, 1), "end": date(season + 1, 1, 1)}


def items(db, sql, params):
    return {"items": [dict(row) for row in db.execute(text(sql), params).mappings()]}


@router.get("/analytics/seasons", response_model=contract.Items[contract.SeasonSummary])
def seasons(db: Annotated[Session, Depends(get_db)], league: League = "KBO"):
    return items(db, f"""
        SELECT EXTRACT(YEAR FROM g.game_date)::integer AS season, p.source,
               COUNT(DISTINCT p.game_id) AS game_count, COUNT(*) AS pitch_count, {VELOCITY}
        {PITCH_SCOPE}
        GROUP BY season,p.source ORDER BY season DESC,p.source
    """, {"league": league})


@router.get("/analytics/teams", response_model=contract.Items[contract.TeamSummary])
def teams(season: Season, db: Annotated[Session, Depends(get_db)], league: League = "KBO"):
    return items(db, f"""
        SELECT {FIELDING_TEAM} AS team,p.source,COUNT(DISTINCT p.game_id) AS game_count,
               COUNT(DISTINCT p.pitcher_id) AS pitcher_count, COUNT(*) AS pitch_count, {VELOCITY}
        {PITCH_SCOPE} AND {DATE_SCOPE}
        GROUP BY team,p.source ORDER BY pitch_count DESC,team,p.source
    """, season_window(league, season))


@router.get("/analytics/pitchers", response_model=contract.Page[contract.PitcherSummary])
def pitchers(
    season: Season, db: Annotated[Session, Depends(get_db)], league: League = "KBO", team: Team = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50, offset: Annotated[int, Query(ge=0)] = 0,
):
    params = season_window(league, season) | {"team": team, "limit": limit, "offset": offset}
    result = items(db, f"""
        WITH summary AS (
            SELECT p.pitcher_id AS player_id,COUNT(DISTINCT p.game_id) AS game_count,
                   COUNT(*) AS pitch_count,{VELOCITY}
            {PITCH_SCOPE} AND {DATE_SCOPE}
            AND (CAST(:team AS text) IS NULL OR ({FIELDING_TEAM})=:team)
            GROUP BY p.pitcher_id ORDER BY pitch_count DESC,player_id LIMIT :limit OFFSET :offset
        )
        SELECT s.*,pl.player_name,pl.source,pl.external_id
        FROM summary s JOIN players pl USING (player_id)
        ORDER BY s.pitch_count DESC,s.player_id
    """, params)
    return result | {"limit": limit, "offset": offset}


def complete_group(count_name, columns):
    complete = " AND ".join(f"t.{name} IS NOT NULL" for name in columns)
    return ", ".join(
        [f"COUNT(*) FILTER (WHERE {complete}) AS {count_name}"]
        + [f"AVG(t.{name}) FILTER (WHERE {complete}) AS avg_{name}" for name in columns]
    )


@router.get("/analytics/vectors", response_model=contract.Items[contract.VectorSummary], responses=contract.NOT_FOUND)
def vectors(
    season: Season, db: Annotated[Session, Depends(get_db)], league: League = "KBO",
    team: Team = None, player_id: PlayerId = None,
):
    if player_id is not None:
        require_in_league(db, Player, player_id, league, "player")
    params = season_window(league, season) | {"team": team, "player_id": player_id}
    return items(db, f"""
        SELECT p.source,p.source_schema_version,p.pitch_type,({PLATE_REFERENCE}) AS plate_reference,
               sp.definition->>'plate_z_method' AS plate_z_method,
               CASE WHEN p.source='kbo-playbyplay' THEN t.release_y_cm END AS tracking_reference_y_cm,
               COUNT(*) AS pitch_count,
               {complete_group("plate_count", ("plate_x_cm", "plate_z_cm"))},
               {complete_group("release_count", ("release_x_cm", "release_y_cm", "release_z_cm"))},
               {complete_group("velocity_vector_count", ("vx_mps", "vy_mps", "vz_mps"))},
               {complete_group("acceleration_vector_count", ("ax_mps2", "ay_mps2", "az_mps2"))},
               COUNT(*) FILTER (WHERE t.az_mps2 > 0) AS positive_az_count
        FROM games g JOIN pitches p USING (game_id)
        LEFT JOIN tracking_data t USING (pitch_id)
        LEFT JOIN source_profiles sp ON (p.league,p.source,p.source_schema_version)=(sp.league,sp.source,sp.schema_version)
        WHERE g.league=:league AND {DATE_SCOPE}
          AND (CAST(:team AS text) IS NULL OR ({FIELDING_TEAM})=:team)
          AND (CAST(:player_id AS integer) IS NULL OR p.pitcher_id=:player_id)
          AND p.description NOT IN ('automatic_ball','automatic_strike')
        GROUP BY p.source,p.source_schema_version,p.pitch_type,plate_reference,plate_z_method,tracking_reference_y_cm
        ORDER BY pitch_count DESC,p.source,p.pitch_type,plate_reference,tracking_reference_y_cm,p.source_schema_version
    """, params)
