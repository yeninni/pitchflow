"""Record quality audits, sampled issues and per-stage ETL results. Adds tables only."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "data_quality_audits",
        sa.Column("audit_id", sa.Integer, primary_key=True),
        sa.Column("league", sa.String(3), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("metrics", JSONB, nullable=False),
        sa.CheckConstraint("league IN ('KBO', 'MLB')", name="ck_quality_audits_league"),
    )
    op.create_index("ix_quality_audits_latest", "data_quality_audits", ["league", "audit_id"])
    op.create_table(
        "data_quality_results",
        sa.Column("audit_id", sa.Integer, sa.ForeignKey("data_quality_audits.audit_id", ondelete="CASCADE"), primary_key=True),
        sa.Column("rule_id", sa.String(8), primary_key=True),
        sa.Column("checked_count", sa.BigInteger, nullable=False),
        sa.Column("failed_count", sa.BigInteger, nullable=False),
        sa.CheckConstraint("failed_count >= 0 AND failed_count <= checked_count", name="ck_quality_results_counts"),
    )
    op.create_table(
        "data_quality_issues",
        sa.Column("issue_id", sa.Integer, primary_key=True),
        sa.Column("audit_id", sa.Integer, sa.ForeignKey("data_quality_audits.audit_id", ondelete="CASCADE"), nullable=False),
        sa.Column("rule_id", sa.String(8), nullable=False),
        sa.Column("game_date", sa.Date),
        sa.Column("record_key", sa.String(128), nullable=False),
    )
    op.create_index("ix_quality_issues_audit_rule", "data_quality_issues", ["audit_id", "rule_id"])
    op.create_table(
        "etl_stage_runs",
        sa.Column("run_id", sa.Integer, sa.ForeignKey("etl_runs.run_id", ondelete="CASCADE"), primary_key=True),
        sa.Column("stage", sa.String(24), primary_key=True),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("input_count", sa.Integer),
        sa.Column("output_count", sa.Integer),
        sa.CheckConstraint("status IN ('success', 'failed')", name="ck_etl_stage_status"),
    )


def downgrade():
    for table in ("etl_stage_runs", "data_quality_issues", "data_quality_results", "data_quality_audits"):
        op.drop_table(table)
