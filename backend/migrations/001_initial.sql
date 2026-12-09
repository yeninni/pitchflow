-- BEARS DATA LAB 초기 스키마
-- 적용: psql -h $POSTGRES_HOST -U $POSTGRES_USER -d $POSTGRES_DB -f backend/migrations/001_initial.sql

CREATE TABLE IF NOT EXISTS players (
    player_id   INTEGER PRIMARY KEY,
    player_name VARCHAR(120),
    bats        VARCHAR(4),
    throws      VARCHAR(4)
);

CREATE TABLE IF NOT EXISTS games (
    game_id   INTEGER PRIMARY KEY,
    game_date DATE NOT NULL,
    home_team VARCHAR(8),
    away_team VARCHAR(8)
);
CREATE INDEX IF NOT EXISTS ix_games_game_date ON games (game_date);

CREATE TABLE IF NOT EXISTS pitches (
    pitch_id       SERIAL PRIMARY KEY,
    game_id        INTEGER NOT NULL REFERENCES games (game_id),
    pitcher_id     INTEGER NOT NULL REFERENCES players (player_id),
    batter_id      INTEGER NOT NULL REFERENCES players (player_id),
    at_bat_number  INTEGER NOT NULL,
    pitch_number   INTEGER NOT NULL,
    inning         INTEGER,
    inning_topbot  VARCHAR(4),
    pitch_type     VARCHAR(8),
    description    VARCHAR(64),
    events         VARCHAR(64),
    CONSTRAINT uq_pitch_key UNIQUE (game_id, at_bat_number, pitch_number)
);
CREATE INDEX IF NOT EXISTS ix_pitches_pitcher_game ON pitches (pitcher_id, game_id);
CREATE INDEX IF NOT EXISTS ix_pitches_batter_game  ON pitches (batter_id, game_id);
CREATE INDEX IF NOT EXISTS ix_pitches_game_inning  ON pitches (game_id, inning);

CREATE TABLE IF NOT EXISTS tracking_data (
    pitch_id       INTEGER PRIMARY KEY REFERENCES pitches (pitch_id),
    velocity_kmh   NUMERIC(6, 2),
    spin_rate_rpm  NUMERIC(7, 2),
    release_x_cm   NUMERIC(7, 2),
    release_z_cm   NUMERIC(7, 2),
    plate_x_cm     NUMERIC(7, 2),
    plate_z_cm     NUMERIC(7, 2),
    movement_x_cm  NUMERIC(7, 2),
    movement_z_cm  NUMERIC(7, 2),
    zone_top_cm    NUMERIC(7, 2),
    zone_bottom_cm NUMERIC(7, 2)
);

CREATE TABLE IF NOT EXISTS batted_balls (
    pitch_id          INTEGER PRIMARY KEY REFERENCES pitches (pitch_id),
    exit_velocity_kmh NUMERIC(6, 2),
    launch_angle_deg  NUMERIC(6, 2),
    distance_m        NUMERIC(7, 2)
);

CREATE TABLE IF NOT EXISTS etl_runs (
    run_id         SERIAL PRIMARY KEY,
    requested_date DATE,
    started_at     TIMESTAMPTZ,
    ended_at       TIMESTAMPTZ,
    status         VARCHAR(16) NOT NULL DEFAULT 'running',
    fetched_count  INTEGER DEFAULT 0,
    accepted_count INTEGER DEFAULT 0,
    rejected_count INTEGER DEFAULT 0,
    inserted_count INTEGER DEFAULT 0,
    updated_count  INTEGER DEFAULT 0,
    error_message  TEXT
);

CREATE TABLE IF NOT EXISTS quality_checks (
    check_id        SERIAL PRIMARY KEY,
    run_id          INTEGER NOT NULL REFERENCES etl_runs (run_id),
    rule_name       VARCHAR(64) NOT NULL,
    severity        VARCHAR(16) NOT NULL,
    evaluated_count INTEGER DEFAULT 0,
    failed_count    INTEGER DEFAULT 0,
    status          VARCHAR(16)
);

CREATE TABLE IF NOT EXISTS rejected_records (
    reject_id   SERIAL PRIMARY KEY,
    run_id      INTEGER NOT NULL REFERENCES etl_runs (run_id),
    source_key  VARCHAR(128),
    rule_name   VARCHAR(64),
    raw_payload JSONB
);
