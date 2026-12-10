"""Add raw provenance and enforce ETL key and log constraints."""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"


def upgrade():
    op.add_column("etl_runs", sa.Column("duplicate_count", sa.Integer, nullable=False, server_default="0"))
    op.add_column("etl_runs", sa.Column("source_ref", sa.Text))
    op.add_column("etl_runs", sa.Column("raw_path", sa.Text))
    op.add_column("etl_runs", sa.Column("source_sha256", sa.String(64)))
    op.add_column("etl_runs", sa.Column("schema_version", sa.String(32)))
    op.create_check_constraint("ck_pitch_positive_sequence", "pitches", "at_bat_number > 0 AND pitch_number > 0")
    op.create_check_constraint("ck_etl_status", "etl_runs", "status IN ('running', 'success', 'empty', 'failed')")
    op.create_index("ix_checks_run_id", "quality_checks", ["run_id"])
    op.create_index("ix_rejects_run_id", "rejected_records", ["run_id"])
    op.create_index("ix_runs_date_id", "etl_runs", ["requested_date", "run_id"])


def downgrade():
    op.drop_index("ix_runs_date_id", table_name="etl_runs")
    op.drop_index("ix_rejects_run_id", table_name="rejected_records")
    op.drop_index("ix_checks_run_id", table_name="quality_checks")
    op.drop_constraint("ck_etl_status", "etl_runs", type_="check")
    op.drop_constraint("ck_pitch_positive_sequence", "pitches", type_="check")
    for column in ("schema_version", "source_sha256", "raw_path", "source_ref", "duplicate_count"):
        op.drop_column("etl_runs", column)
