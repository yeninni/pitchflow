"""Namespace source IDs while preserving the existing MLB primary keys."""

import json

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0003"
down_revision = "0002"

LEAGUES = ("KBO", "MLB")
MLB_VERSION = "savant-csv-119-v1"


def add_identity_columns(table):
    op.add_column(table, sa.Column("league", sa.String(3), nullable=False, server_default="MLB"))
    op.add_column(table, sa.Column("source", sa.String(64), nullable=False, server_default="statcast"))
    op.create_check_constraint(f"ck_{table}_league", table, "league IN ('KBO', 'MLB')")


def upgrade():
    # Preserve the complete legacy signed-int PK space. New MLB IDs below the
    # reserved range still match their historical public identifiers.
    for table, key in (("players", "player_id"), ("games", "game_id")):
        add_identity_columns(table)
        op.add_column(table, sa.Column("external_id", sa.String(128)))
        op.execute(f"UPDATE {table} SET external_id = {key}::text")
        op.alter_column(table, "external_id", nullable=False)
        op.create_unique_constraint(f"uq_{table}_external", table, ["league", "source", "external_id"])
        op.create_unique_constraint(f"uq_{table}_source_key", table, ["league", "source", key])
        op.execute(
            f"CREATE SEQUENCE {table}_source_id_seq AS INTEGER MINVALUE 1000000000 "
            f"START WITH 1000000000 OWNED BY {table}.{key}"
        )
        # The sequence has its own transaction-safe counter. Skip any existing
        # native MLB IDs that happen to lie in the reserved range.
        op.execute(
            f"SELECT setval('{table}_source_id_seq', "
            f"GREATEST(COALESCE(max({key})::bigint + 1, 1000000000), 1000000000), false) FROM {table}"
        )
    op.create_index("ix_games_league_date", "games", ["league", "game_date"])

    op.create_table(
        "source_profiles",
        sa.Column("league", sa.String(3), nullable=False),
        sa.Column("source", sa.String(64), nullable=False),
        sa.Column("schema_version", sa.String(32), nullable=False),
        sa.Column("definition", JSONB, nullable=False),
        sa.PrimaryKeyConstraint("league", "source", "schema_version"),
        sa.CheckConstraint("league IN ('KBO', 'MLB')", name="ck_source_profiles_league"),
    )
    definition = json.dumps({
        "capabilities": dict.fromkeys(["pitch_type", "velocity", "plate_location", "spin", "movement", "batted_ball"], True),
        "plate_reference": None,
    })
    op.execute(
        f"INSERT INTO source_profiles VALUES ('MLB','statcast','{MLB_VERSION}', '{definition}'::jsonb)"
    )

    add_identity_columns("pitches")
    op.add_column("pitches", sa.Column("source_schema_version", sa.String(32)))
    op.add_column("pitches", sa.Column("source_record_id", sa.Text))
    op.add_column("pitches", sa.Column("ingested_at", sa.DateTime(timezone=True)))
    op.execute(
        "UPDATE pitches SET source_record_id = concat_ws('/',game_id,at_bat_number,pitch_number), "
        f"source_schema_version = '{MLB_VERSION}'"
    )
    op.create_unique_constraint("uq_pitch_source_record", "pitches", ["league", "source", "source_record_id"])
    op.create_foreign_key("fk_pitches_source_profile", "pitches", "source_profiles",
                          ["league", "source", "source_schema_version"], ["league", "source", "schema_version"])
    for col, parent, pk in (("game_id", "games", "game_id"),
                            ("pitcher_id", "players", "player_id"), ("batter_id", "players", "player_id")):
        op.create_foreign_key(f"fk_pitches_{col}_source", "pitches", parent,
                              ["league", "source", col], ["league", "source", pk])

    add_identity_columns("etl_runs")
    op.create_index("ix_runs_source_date", "etl_runs", ["league", "source", "requested_date", "ended_at"])


def downgrade():
    raise RuntimeError("This revision preserves multi-league identity; recover to a separate database from the pre-migration backup.")
