"""Version the existing PostgreSQL schema."""

from pathlib import Path

from alembic import op

revision = "0001"
down_revision = None


def upgrade():
    sql = Path(__file__).resolve().parent.parent.joinpath("001_initial.sql").read_text()
    for statement in sql.split(";"):
        if statement.strip():
            op.execute(statement)


def downgrade():
    for table in ("rejected_records", "quality_checks", "etl_runs", "batted_balls",
                  "tracking_data", "pitches", "games", "players"):
        op.drop_table(table)
