"""Counts by game date and the most recent successful quality result for each day."""

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..db import get_db
from ..schemas import api as contract
from .filters import DATES_SQL, dates

router = APIRouter()


@router.get("/overview", response_model=contract.Overview)
def overview(
    window: Annotated[dict, Depends(dates)], db: Annotated[Session, Depends(get_db)],
    league: contract.League = "MLB",
) -> dict:
    window = window | {"league": league}
    counts = db.execute(text(f"""
        WITH day_games AS (SELECT g.game_id FROM games g WHERE g.league=:league AND {DATES_SQL}),
        selected AS (
            SELECT p.* FROM pitches p JOIN day_games USING (game_id)
        ), participants AS (
            SELECT pitcher_id AS player_id FROM selected UNION SELECT batter_id FROM selected
        )
        SELECT (SELECT COUNT(*) FROM day_games) AS game_count,
               (SELECT COUNT(*) FROM participants) AS player_count,
               COUNT(*) AS pitch_record_count,
               COUNT(*) FILTER (WHERE description NOT IN ('automatic_ball', 'automatic_strike')) AS pitch_count
        FROM selected
    """), window).mappings().one()

    daily = db.execute(text(f"""
        WITH pitch_counts AS (
            SELECT g.game_date, COUNT(*) FILTER (
                WHERE p.description NOT IN ('automatic_ball', 'automatic_strike')
            ) AS pitch_count
            FROM games g JOIN pitches p USING (game_id) WHERE g.league=:league AND {DATES_SQL}
            GROUP BY g.game_date
        ), latest_by_source AS (
            SELECT DISTINCT ON (source, requested_date) requested_date AS game_date,
                   accepted_count, rejected_count, duplicate_count
            FROM etl_runs WHERE league=:league AND status IN ('success', 'empty')
            ORDER BY source, requested_date, ended_at DESC, run_id DESC
        ), latest AS (
            SELECT game_date, SUM(accepted_count) AS accepted_count, SUM(rejected_count) AS rejected_count,
                   SUM(duplicate_count) AS duplicate_count FROM latest_by_source GROUP BY game_date
        )
        SELECT g.game_date, COALESCE(pitch_count, 0) AS pitch_count, accepted_count,
               rejected_count, duplicate_count
        FROM (latest FULL JOIN pitch_counts USING (game_date)) AS g
        WHERE {DATES_SQL}
        ORDER BY g.game_date
    """), window).mappings().all()
    accepted = sum(row.accepted_count or 0 for row in daily)
    evaluated = accepted + sum(row.rejected_count or 0 for row in daily)
    sources = db.execute(text("""
        SELECT source, schema_version, definition->'capabilities' AS capabilities,
               definition->>'license' AS license, definition->>'artifact_revision' AS artifact_revision,
               definition->>'source_url' AS source_url
        FROM source_profiles WHERE league=:league ORDER BY source, schema_version
    """), {"league": league}).mappings().all()
    return dict(counts) | {
        "league": league,
        "sources": [dict(source) for source in sources],
        "quality_pass_pct": round(100 * accepted / evaluated, 2) if evaluated else None,
        "daily": [dict(row) for row in daily],
    }
