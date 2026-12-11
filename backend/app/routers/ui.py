"""Read-only page queries. Existing API paths and defaults remain available."""

from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..db import get_db
from ..models.player import Player
from ..schemas.api import League
from ..schemas.tracking import TrajectoryReply
from ..services.trajectory import KBO_SCHEMA, reconstruct
from .analytics import DATE_SCOPE, FIELDING_TEAM, Season, Team, season_window, items
from .filters import dates, require_in_league

router = APIRouter()
Db = Annotated[Session, Depends(get_db)]
Id = Annotated[int, Query(gt=0, le=2_147_483_647)]
OptionalId = Annotated[int | None, Query(gt=0, le=2_147_483_647)]
PitchType = Annotated[str | None, Query(max_length=8)]
Limit = Annotated[int, Query(ge=1, le=200)]
ACTUAL = "p.description NOT IN ('automatic_ball','automatic_strike')"
SCOPE = f"""
    FROM games g JOIN pitches p USING (game_id)
    LEFT JOIN tracking_data t USING (pitch_id)
    WHERE g.league=:league AND {DATE_SCOPE} AND {ACTUAL}
"""
TEAM_SCOPE = f"AND (CAST(:team AS text) IS NULL OR ({FIELDING_TEAM})=:team)"
PITCHER_TEAM = "CASE p.inning_topbot WHEN 'Top' THEN g.home_team WHEN 'Bot' THEN g.away_team END"
TYPE_SCOPE = "AND (CAST(:pitch_type AS text) IS NULL OR p.pitch_type=:pitch_type)"
COORD_COLUMNS = "t.release_x_cm,t.release_y_cm,t.release_z_cm,t.vx_mps,t.vy_mps,t.vz_mps,t.ax_mps2,t.ay_mps2,t.az_mps2"
HITS = ("single", "double", "triple", "home_run")
AT_BATS = HITS + ("field_out", "force_out", "grounded_into_double_play", "double_play",
                  "triple_play", "strikeout", "strikeout_double_play", "field_error",
                  "fielders_choice", "fielders_choice_out", "other_out")
NON_AT_BATS = ("walk", "intent_walk", "hit_by_pitch", "sac_fly", "sac_bunt",
               "sac_fly_double_play", "sac_bunt_double_play", "catcher_interf", "catcher_interference")
STORED_PAIR = "NOT (p.source='kbo-playbyplay' AND g.game_date < DATE '2024-01-01')"


def physical_set(db, params):
    return dict(db.execute(text(f"""
        SELECT COUNT(DISTINCT p.game_id) AS game_count, COUNT(DISTINCT p.pitcher_id) AS pitcher_count,
               COUNT(*) AS pitch_count, COUNT(p.pitch_type) AS classified_count,
               COUNT(t.velocity_kmh) AS velocity_count, AVG(t.velocity_kmh) AS avg_velocity_kmh,
               COUNT(*) FILTER (WHERE t.plate_x_cm IS NOT NULL AND t.plate_z_cm IS NOT NULL) AS location_count,
               COUNT(*) FILTER (WHERE t.vx_mps IS NOT NULL AND t.vy_mps IS NOT NULL AND t.vz_mps IS NOT NULL
                 AND t.ax_mps2 IS NOT NULL AND t.ay_mps2 IS NOT NULL AND t.az_mps2 IS NOT NULL) AS vector_count
        {SCOPE} {TEAM_SCOPE}
    """), params).mappings().one())


def source_profiles(db, params):
    return items(db, """
        SELECT source,schema_version,definition->>'license' AS license,
               definition->>'artifact_revision' AS artifact_revision,
               definition->>'source_url' AS source_url
        FROM source_profiles WHERE league=:league ORDER BY source
    """, params)["items"]
@router.get("/ui/overview")
def overview_charts(season: Season, db: Db, league: League = "KBO", team: Team = None, pitch_type: PitchType = None):
    params = season_window(league, season) | {"team": team, "pitch_type": pitch_type}
    metrics = physical_set(db, params)
    series = items(db, f"""
        SELECT p.pitch_type, COUNT(*) AS pitch_count, COUNT(t.velocity_kmh) AS velocity_count,
               AVG(t.velocity_kmh) AS avg_velocity_kmh
        {SCOPE} {TEAM_SCOPE}
        GROUP BY p.pitch_type ORDER BY pitch_count DESC, p.pitch_type
    """, params)["items"]
    trend = items(db, f"""
        SELECT to_char(g.game_date,'YYYY-MM') AS month, COUNT(t.velocity_kmh) AS sample_count,
               AVG(t.velocity_kmh) AS velocity_kmh
        {SCOPE} {TEAM_SCOPE} {TYPE_SCOPE}
        GROUP BY month ORDER BY month
    """, params)["items"]
    team_rows = items(db, f"""
        SELECT {FIELDING_TEAM} AS team, COUNT(*) AS pitch_count, AVG(t.velocity_kmh) AS avg_velocity_kmh,
               COUNT(t.velocity_kmh) AS velocity_count, COUNT(*) FILTER (WHERE p.pitch_type='FF') AS fastball_count
        {SCOPE} {TEAM_SCOPE}
        GROUP BY team ORDER BY pitch_count DESC, team
    """, params)["items"]
    if team is None:
        season_rows = items(db, """
            SELECT EXTRACT(YEAR FROM game_date)::int AS season, COUNT(*) AS game_count,
                   SUM(pitch_count) AS pitch_count
            FROM (
                SELECT g.game_id, g.game_date, COUNT(*) AS pitch_count
                FROM games g JOIN pitches p USING (game_id)
                WHERE g.league=:league AND p.description NOT IN ('automatic_ball','automatic_strike')
                GROUP BY g.game_id, g.game_date
            ) d GROUP BY season ORDER BY season
        """, params)["items"]
    else:
        season_rows = items(db, f"""
            SELECT EXTRACT(YEAR FROM g.game_date)::int AS season, COUNT(DISTINCT g.game_id) AS game_count,
                   COUNT(*) AS pitch_count
            FROM games g JOIN pitches p USING (game_id)
            WHERE g.league=:league AND {ACTUAL} AND ({FIELDING_TEAM})=:team
            GROUP BY season ORDER BY season
        """, params)["items"]
    profiles = source_profiles(db, params)
    last = db.scalar(text("""
        SELECT MAX(ended_at) FROM etl_runs
        WHERE league=:league AND status='success' AND requested_date>=:start AND requested_date<:end
    """), params)
    return {"metrics": metrics, "mix": series, "trend": trend, "teams": team_rows,
            "seasons": season_rows, "sources": profiles, "as_of": last}


@router.get("/ui/player")
def player_charts(
    season: Season, player_id: Id, db: Db, league: League = "KBO",
    team: Team = None, pitch_type: PitchType = None,
):
    require_in_league(db, Player, player_id, league, "player")
    params = season_window(league, season) | {"team": team, "player_id": player_id, "pitch_type": pitch_type}
    scope = f"{SCOPE} {TEAM_SCOPE} {TYPE_SCOPE} AND p.pitcher_id=:player_id"
    groups = items(db, f"""
        SELECT p.pitch_type, COUNT(*) AS pitch_count, COUNT(t.velocity_kmh) AS velocity_count,
               AVG(t.velocity_kmh) AS avg_velocity_kmh, MAX(t.velocity_kmh) AS max_velocity_kmh,
               PERCENTILE_CONT(ARRAY[0.25,0.5,0.75]) WITHIN GROUP (ORDER BY t.velocity_kmh) AS velocity_quartiles,
               MIN(t.velocity_kmh) AS min_velocity_kmh,
               COUNT(*) FILTER (WHERE t.plate_x_cm IS NOT NULL AND t.plate_z_cm IS NOT NULL) AS location_count,
               AVG(t.spin_rate_rpm) AS avg_spin_rate_rpm
        {scope} GROUP BY p.pitch_type ORDER BY pitch_count DESC, p.pitch_type
    """, params)["items"]
    series = items(db, f"""
        SELECT g.game_date, COUNT(t.velocity_kmh) AS sample_count, AVG(t.velocity_kmh) AS velocity_kmh,
               p.pitch_type
        {scope} GROUP BY g.game_date,p.pitch_type ORDER BY g.game_date,p.pitch_type
    """, params)["items"]
    points = items(db, f"""
        WITH ranked AS (
            SELECT p.pitch_id, g.game_date, p.pitch_type, t.velocity_kmh, t.plate_x_cm,
                   CASE WHEN {STORED_PAIR} THEN t.plate_z_cm END AS plate_z_cm,
                   t.release_x_cm,t.release_y_cm,t.release_z_cm,t.movement_x_cm,t.movement_z_cm,
                   row_number() OVER (ORDER BY g.game_date,g.game_id,p.at_bat_number,p.pitch_number) AS rn,
                   count(*) OVER () AS n
            {scope}
        )
        SELECT * FROM ranked WHERE mod(rn-1, GREATEST(1,(n+599)/600))=0
        ORDER BY rn
    """, params)["items"]
    return {"groups": groups, "trend": series, "points": points, "sampling_limit": 600}


@router.get("/ui/pitches")
def pitch_list(
    season: Season, db: Db, league: League = "KBO", game_id: OptionalId = None, pitcher_id: OptionalId = None,
    batter_id: OptionalId = None, pitch_type: PitchType = None, tracking_only: bool = False,
    limit: Limit = 50, offset: Annotated[int, Query(ge=0)] = 0,
    inning: Annotated[int | None, Query(ge=1, le=99)] = None, sort: Literal["sequence","velocity"] = "sequence",
    team: Team = None, game_date: date | None = None,
):
    if game_id is None and pitcher_id is None:
        raise HTTPException(422, "Select a game or pitcher.")
    params = season_window(league, season) | {
        "game_id": game_id, "pitcher_id": pitcher_id, "batter_id": batter_id, "pitch_type": pitch_type,
        "tracking_only": tracking_only, "limit": limit, "offset": offset, "inning": inning, "sort": sort,
        "team": team, "game_date": game_date, "replay_schema": KBO_SCHEMA,
    }
    result = items(db, f"""
        SELECT p.pitch_id,p.game_id,g.game_date,g.home_team,g.away_team,p.source,p.pitcher_id,p.batter_id,
               pitcher.player_name AS pitcher_name,batter.player_name AS batter_name,p.inning,p.inning_topbot,
               p.at_bat_number,p.pitch_number,p.pitch_type,p.description,p.events,t.velocity_kmh,
               t.plate_x_cm,CASE WHEN {STORED_PAIR} THEN t.plate_z_cm END AS plate_z_cm,
               c.balls,c.strikes,c.post_home_score,c.post_away_score,
               COALESCE(p.source='kbo-playbyplay' AND p.source_schema_version=:replay_schema
                 AND t.release_x_cm IS NOT NULL AND t.release_y_cm IS NOT NULL AND t.release_z_cm IS NOT NULL
                 AND t.vx_mps IS NOT NULL AND t.vy_mps < 0 AND t.vz_mps IS NOT NULL
                 AND t.ax_mps2 IS NOT NULL AND t.ay_mps2 IS NOT NULL AND t.az_mps2 <= 0
                 AND t.plate_x_cm IS NOT NULL, FALSE) AS replay_candidate
        FROM games g JOIN pitches p USING (game_id)
        LEFT JOIN tracking_data t USING (pitch_id) LEFT JOIN pitch_context c USING (pitch_id)
        JOIN players pitcher ON p.pitcher_id=pitcher.player_id
        JOIN players batter ON p.batter_id=batter.player_id
        WHERE g.league=:league AND {DATE_SCOPE} AND {ACTUAL} {TYPE_SCOPE}
          AND (CAST(:team AS text) IS NULL OR ({PITCHER_TEAM})=:team)
          AND (CAST(:game_id AS int) IS NULL OR p.game_id=:game_id)
          AND (CAST(:game_date AS date) IS NULL OR g.game_date=:game_date)
          AND (CAST(:pitcher_id AS int) IS NULL OR p.pitcher_id=:pitcher_id)
          AND (CAST(:batter_id AS int) IS NULL OR p.batter_id=:batter_id)
          AND (CAST(:inning AS int) IS NULL OR p.inning=:inning)
          AND (NOT :tracking_only OR (p.source='kbo-playbyplay' AND t.release_y_cm IS NOT NULL AND t.vy_mps IS NOT NULL))
        ORDER BY CASE WHEN :sort='velocity' THEN t.velocity_kmh END DESC NULLS LAST,
                 g.game_date DESC,p.game_id,p.at_bat_number,p.pitch_number
        LIMIT :limit OFFSET :offset
    """, params)
    return result | {"limit": limit, "offset": offset}


@router.get("/pitches/{pitch_id}/trajectory", response_model=TrajectoryReply)
def trajectory(pitch_id: Annotated[int, Path(gt=0, le=2_147_483_647)], db: Db, league: League = "KBO"):
    row = db.execute(text(f"""
        SELECT p.pitch_id,p.game_id,g.game_date,p.pitch_type,p.inning,p.inning_topbot,p.at_bat_number,p.pitch_number,
               {PITCHER_TEAM} AS pitcher_team,
               CASE p.inning_topbot WHEN 'Top' THEN g.away_team WHEN 'Bot' THEN g.home_team END AS opponent_team,
               p.league,p.pitcher_id,g.home_team,g.away_team,c.balls,c.strikes,
               p.source,p.source_schema_version,p.description,t.velocity_kmh,t.plate_x_cm,t.plate_z_cm,
               t.zone_top_cm,t.zone_bottom_cm,pitcher.player_name AS pitcher_name,batter.player_name AS batter_name,
               {COORD_COLUMNS}
        FROM pitches p JOIN games g USING (game_id) LEFT JOIN tracking_data t USING (pitch_id)
        LEFT JOIN pitch_context c USING (pitch_id)
        JOIN players pitcher ON pitcher.player_id=p.pitcher_id
        JOIN players batter ON batter.player_id=p.batter_id
        WHERE p.pitch_id=:id AND p.league=:league AND {ACTUAL}
    """), {"id": pitch_id, "league": league}).mappings().one_or_none()
    if row is None:
        raise HTTPException(404, "Pitch not found")
    return {"pitch": dict(row), "trajectory": reconstruct(row)}


@router.get("/ui/matchup")
def matchup(season: Season, pitcher_id: Id, batter_id: Id, db: Db, league: League = "KBO"):
    require_in_league(db, Player, pitcher_id, league, "player")
    require_in_league(db, Player, batter_id, league, "player")
    params = season_window(league, season) | {
        "pitcher": pitcher_id, "batter": batter_id, "hits": list(HITS),
        "at_bats": list(AT_BATS), "terminal": sorted(set(AT_BATS + NON_AT_BATS)),
    }
    scope = f"""
        WITH selected AS (
            SELECT p.pitch_type,p.events,p.description,p.pitch_id,g.game_date,c.balls,c.strikes,t.plate_x_cm,
                   CASE WHEN {STORED_PAIR} THEN t.plate_z_cm END AS plate_z_cm,
                   (p.description LIKE 'swinging_strike%' OR p.description IN ('missed_bunt')) AS whiff,
                   (p.description LIKE 'hit_into_play%' OR p.description LIKE 'swinging_strike%'
                     OR p.description IN ('foul','foul_tip','foul_bunt','bunt_foul_tip','missed_bunt')) AS swing
            FROM pitches p JOIN games g USING (game_id) LEFT JOIN tracking_data t USING (pitch_id)
            LEFT JOIN pitch_context c USING (pitch_id)
            WHERE g.league=:league AND {DATE_SCOPE} AND p.pitcher_id=:pitcher AND p.batter_id=:batter AND {ACTUAL}
        )
    """
    summary_sql = """
        COUNT(*) AS pitches, COUNT(*) FILTER (WHERE events=ANY(:terminal)) AS pa,
        COUNT(*) FILTER (WHERE events=ANY(:at_bats)) AS at_bats,
        COUNT(*) FILTER (WHERE events=ANY(:hits)) AS hits,
        COUNT(*) FILTER (WHERE events IN ('strikeout','strikeout_double_play')) AS strikeouts,
        COUNT(*) FILTER (WHERE events IS NOT NULL AND NOT(events=ANY(:terminal))) AS unclassified_pa,
        COUNT(*) FILTER (WHERE swing) AS swings, COUNT(*) FILTER (WHERE whiff) AS whiffs
    """
    return {
        "summary": dict(db.execute(text(scope + f"SELECT {summary_sql} FROM selected"), params).mappings().one()),
        "mix": items(db, scope + f"SELECT pitch_type,{summary_sql} FROM selected GROUP BY pitch_type ORDER BY pitches DESC", params)["items"],
        "events": items(db, scope + """
            SELECT events, COUNT(*) AS count FROM selected WHERE events IS NOT NULL GROUP BY events ORDER BY count DESC
        """, params)["items"],
        "counts": items(db, scope + """
            SELECT balls,strikes,pitch_type,COUNT(*) AS count FROM selected
            WHERE balls IS NOT NULL AND strikes IS NOT NULL GROUP BY balls,strikes,pitch_type
            ORDER BY balls,strikes,pitch_type
        """, params)["items"],
        "locations": items(db, scope + """
            SELECT pitch_id,pitch_type,plate_x_cm,plate_z_cm,swing,whiff FROM selected
            WHERE plate_x_cm IS NOT NULL AND plate_z_cm IS NOT NULL
            ORDER BY game_date DESC,pitch_id LIMIT 600
        """, params)["items"],
    }


@router.get("/ui/game-context")
def game_context(game_id: Id, db: Db, league: League = "KBO"):
    row = db.execute(text("""
        SELECT c.post_home_score AS home_score,c.post_away_score AS away_score
        FROM pitches p JOIN pitch_context c USING (pitch_id)
        WHERE p.game_id=:id AND p.league=:league AND c.post_home_score IS NOT NULL AND c.post_away_score IS NOT NULL
        ORDER BY p.at_bat_number DESC,p.pitch_number DESC LIMIT 1
    """), {"id": game_id, "league": league}).mappings().one_or_none()
    return dict(row) if row is not None else {"home_score": None, "away_score": None}


@router.get("/ui/data")
def data_health(
    db: Db, window: Annotated[dict, Depends(dates)], league: League = "KBO",
    status: Literal["running", "success", "empty", "failed"] | None = None,
):
    params = window | {"league": league, "status": status}
    run_scope = """
        league=:league AND (CAST(:start AS date) IS NULL OR requested_date>=:start)
        AND (CAST(:end AS date) IS NULL OR requested_date<=:end)
    """
    reports = items(db, f"""
        SELECT status, count(*) AS count, sum(fetched_count) AS fetched,
               sum(inserted_count) AS inserted, sum(updated_count) AS updated,
               sum(rejected_count) AS rejected, max(ended_at) AS last_finished
        FROM etl_runs WHERE {run_scope} GROUP BY status ORDER BY status
    """, params)["items"]
    check_rows = items(db, f"""
        SELECT q.rule_name,q.severity,SUM(q.evaluated_count) AS checked,SUM(q.failed_count) AS flagged
        FROM quality_checks q JOIN etl_runs USING (run_id) WHERE {run_scope}
          AND (CAST(:status AS text) IS NULL OR etl_runs.status=:status)
        GROUP BY q.rule_name,q.severity ORDER BY q.rule_name
    """, params)["items"]
    recon = items(db, f"""
        WITH latest AS (
            SELECT DISTINCT ON (source,requested_date) *
            FROM etl_runs WHERE {run_scope} AND status IN ('success','empty')
            ORDER BY source,requested_date,ended_at DESC,run_id DESC
        )
        SELECT source,schema_version,SUM(fetched_count) AS fetched,SUM(accepted_count) AS accepted,
               SUM(rejected_count) AS rejected,SUM(non_pitch_count) AS non_pitch,SUM(duplicate_count) AS duplicate
        FROM latest GROUP BY source,schema_version ORDER BY source,schema_version
    """, params)["items"]
    coverage = items(db, f"""
        SELECT p.source, COUNT(*) AS sample_count, COUNT(p.pitch_type) AS pitch_type,
               COUNT(t.velocity_kmh) AS velocity, COUNT(t.spin_rate_rpm) AS spin,
               COUNT(*) FILTER (WHERE t.plate_x_cm IS NOT NULL AND t.plate_z_cm IS NOT NULL) AS plate,
               COUNT(*) FILTER (WHERE t.release_x_cm IS NOT NULL AND t.release_z_cm IS NOT NULL) AS release,
               COUNT(*) FILTER (WHERE t.vx_mps IS NOT NULL AND t.vy_mps IS NOT NULL AND t.vz_mps IS NOT NULL
                 AND t.ax_mps2 IS NOT NULL AND t.ay_mps2 IS NOT NULL AND t.az_mps2 IS NOT NULL) AS vectors
        FROM pitches p JOIN games g USING (game_id) LEFT JOIN tracking_data t USING (pitch_id)
        WHERE g.league=:league AND {ACTUAL}
          AND (CAST(:start AS date) IS NULL OR g.game_date>=:start)
          AND (CAST(:end AS date) IS NULL OR g.game_date<=:end)
        GROUP BY p.source ORDER BY p.source
    """, params)["items"]
    return {"runs": reports, "quality": check_rows, "reconciliation": recon, "coverage": coverage,
            "sources": source_profiles(db, params)}


@router.get("/ui/catalog")
def catalog(db: Db, league: League = "KBO"):
    return items(db, """
        SELECT EXTRACT(YEAR FROM game_date)::int AS season, MAX(game_date) AS latest_date
        FROM games WHERE league=:league GROUP BY season ORDER BY season DESC
    """, {"league": league})
