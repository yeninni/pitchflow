"""COPY a normalized KBO day into temporary staging and merge it transactionally."""

import pandas as pd
from sqlalchemy import text

from . import transform

PITCH_FIELDS = (
    "at_bat_number", "pitch_number", "inning", "inning_topbot", "pitch_type",
    "description", "events", "source_record_id",
)
MEASUREMENTS = tuple(transform.TRACKING | transform.VECTOR_MEASUREMENTS)
BATTED = tuple(transform.BATTED)
STAGING_FIELDS = ("game_external_id", "pitcher_external_id", "batter_external_id",
                  "pitcher_name", "batter_name", "game_date", "home_team", "away_team",
                  *PITCH_FIELDS, *MEASUREMENTS, *BATTED, "is_batted_ball")
KEY = ("game_id", "at_bat_number", "pitch_number")


def write_stage(db, frame):
    velocities = set(transform.VECTOR_MEASUREMENTS)
    measurement_sql = ", ".join(
        f"{name} numeric(9,{3 if name in velocities else 2})" for name in MEASUREMENTS + BATTED
    )
    db.execute(text(f"""
        CREATE TEMP TABLE pitchflow_stage (
            game_external_id text, pitcher_external_id text, batter_external_id text,
            pitcher_name text, batter_name text, game_date date, home_team text, away_team text,
            at_bat_number integer, pitch_number integer, inning integer, inning_topbot text, pitch_type text,
            description text, events text, source_record_id text,
            {measurement_sql}, is_batted_ball boolean, game_id integer, pitcher_id integer, batter_id integer
        ) ON COMMIT DROP
    """))
    stage = frame.rename(columns={
        "game_id": "game_external_id", "pitcher_id": "pitcher_external_id", "batter_id": "batter_external_id",
    }).reindex(columns=STAGING_FIELDS).astype(object)
    stage = stage.where(stage.notna(), None)
    raw_connection = db.connection().connection.driver_connection
    with raw_connection.cursor() as cur, cur.copy(
        f"COPY pitchflow_stage ({', '.join(STAGING_FIELDS)}) FROM STDIN"
    ) as copy:
        for row in stage.itertuples(index=False, name=None):
            copy.write_row(row)


def resolve_dimensions(db, scope):
    db.execute(text("""
        WITH people AS (
            SELECT pitcher_external_id AS external_id, pitcher_name AS name FROM pitchflow_stage
            UNION SELECT batter_external_id, batter_name FROM pitchflow_stage
        ), ids AS (
            SELECT external_id, CASE WHEN COUNT(DISTINCT name) = 1 THEN min(name) END AS name
            FROM people GROUP BY external_id
        )
        INSERT INTO players (player_id, league, source, external_id, player_name)
        SELECT COALESCE(p.player_id,
            CASE WHEN :league='MLB' THEN
                CASE WHEN i.external_id::bigint < 1000000000 THEN i.external_id::integer END
            END, nextval('players_source_id_seq')), :league, :source,
               i.external_id, i.name
        FROM ids i LEFT JOIN players p ON (p.league, p.source, p.external_id) = (:league, :source, i.external_id)
        WHERE p.player_id IS NULL OR (p.player_name IS NULL AND i.name IS NOT NULL)
        ORDER BY i.external_id
        ON CONFLICT (league, source, external_id) DO UPDATE SET player_name = EXCLUDED.player_name
        WHERE players.player_name IS NULL
    """), scope)
    db.execute(text("""
        WITH ids AS (
            SELECT DISTINCT game_external_id AS external_id, game_date, home_team, away_team FROM pitchflow_stage
        )
        INSERT INTO games (game_id, league, source, external_id, game_date, home_team, away_team)
        SELECT COALESCE(g.game_id,
            CASE WHEN :league='MLB' THEN
                CASE WHEN i.external_id::bigint < 1000000000 THEN i.external_id::integer END
            END, nextval('games_source_id_seq')), :league, :source,
               i.external_id, i.game_date, i.home_team, i.away_team
        FROM ids i LEFT JOIN games g ON (g.league, g.source, g.external_id) = (:league, :source, i.external_id)
        WHERE g.game_id IS NULL OR (g.game_date, g.home_team, g.away_team) IS DISTINCT FROM (i.game_date, i.home_team, i.away_team)
        ORDER BY i.external_id
        ON CONFLICT (league, source, external_id) DO UPDATE SET home_team=EXCLUDED.home_team, away_team=EXCLUDED.away_team
        WHERE games.game_date = EXCLUDED.game_date
    """), scope)
    db.execute(text("""
        UPDATE pitchflow_stage s SET game_id=g.game_id, pitcher_id=p.player_id, batter_id=b.player_id
        FROM games g, players p, players b
        WHERE (g.league, g.source, g.external_id, g.game_date) = (:league, :source, s.game_external_id, s.game_date)
          AND (p.league, p.source, p.external_id) = (:league, :source, s.pitcher_external_id)
          AND (b.league, b.source, b.external_id) = (:league, :source, s.batter_external_id)
    """), scope)
    if db.scalar(text("SELECT EXISTS (SELECT 1 FROM pitchflow_stage WHERE game_id IS NULL)")):
        raise ValueError("game date or source identity could not be resolved")


def merge_measurements(db, table, columns, *, batted=False):
    fields = ", ".join(columns)
    source_fields = ", ".join(f"s.{name}" for name in columns)
    assignment = ", ".join(f"{col}=EXCLUDED.{col}" for col in columns)
    current = ", ".join(f"{table}.{col}" for col in columns)
    excluded = ", ".join(f"EXCLUDED.{col}" for col in columns)
    condition = "WHERE s.is_batted_ball" if batted else ""
    return set(db.scalars(text(f"""
        INSERT INTO {table} (pitch_id, {fields})
        SELECT p.pitch_id, {source_fields} FROM pitchflow_stage s
        JOIN pitches p USING (game_id, at_bat_number, pitch_number)
        {condition}
        ON CONFLICT (pitch_id) DO UPDATE SET {assignment}
        WHERE ROW({current}) IS DISTINCT FROM ROW({excluded})
        RETURNING pitch_id
    """)))


def load_day(db, frame: pd.DataFrame, profile):
    if frame.empty:
        return 0, 0
    write_stage(db, frame)
    scope = {"league": profile.league, "source": profile.source}
    resolve_dimensions(db, scope)
    fields = ("game_id", "pitcher_id", "batter_id", *PITCH_FIELDS)
    sql_fields = ", ".join(fields)
    params = scope | {"version": profile.schema_version}
    inserted = set(db.scalars(text(f"""
        INSERT INTO pitches ({sql_fields}, league, source, source_schema_version, ingested_at)
        SELECT {sql_fields}, :league, :source, :version, clock_timestamp()
        FROM pitchflow_stage ORDER BY game_id, at_bat_number, pitch_number
        ON CONFLICT (game_id, at_bat_number, pitch_number) DO NOTHING
        RETURNING pitch_id
    """), params))
    mutable = [field for field in fields if field not in KEY]
    assignment = ", ".join(f"{field}=s.{field}" for field in mutable)
    before = ", ".join(f"p.{field}" for field in mutable)
    after = ", ".join(f"s.{field}" for field in mutable)
    updated = set(db.scalars(text(f"""
        UPDATE pitches p SET {assignment}, source_schema_version=:version, ingested_at=clock_timestamp()
        FROM pitchflow_stage s
        WHERE (p.game_id,p.at_bat_number,p.pitch_number)=(s.game_id,s.at_bat_number,s.pitch_number)
        AND ROW({before},p.source_schema_version) IS DISTINCT FROM ROW({after},CAST(:version AS text))
        RETURNING p.pitch_id
    """), params))
    updated |= merge_measurements(db, "tracking_data", MEASUREMENTS)
    updated |= merge_measurements(db, "batted_balls", BATTED, batted=True)
    updated |= set(db.scalars(text("""
        DELETE FROM batted_balls b USING pitches p, pitchflow_stage s
        WHERE b.pitch_id=p.pitch_id AND NOT s.is_batted_ball
          AND (p.game_id,p.at_bat_number,p.pitch_number)=(s.game_id,s.at_bat_number,s.pitch_number)
        RETURNING b.pitch_id
    """)))
    return len(inserted), len(updated - inserted)
