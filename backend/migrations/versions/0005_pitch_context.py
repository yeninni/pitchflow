"""Add optional game context from validated source records."""

from alembic import op
import sqlalchemy as sa

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "pitch_context",
        sa.Column("pitch_id", sa.Integer, sa.ForeignKey("pitches.pitch_id", ondelete="CASCADE"), primary_key=True),
        sa.Column("balls", sa.SmallInteger),
        sa.Column("strikes", sa.SmallInteger),
        sa.Column("post_home_score", sa.SmallInteger),
        sa.Column("post_away_score", sa.SmallInteger),
        sa.Column("source_sha256", sa.String(64), nullable=False),
        sa.CheckConstraint("balls BETWEEN 0 AND 3 AND strikes BETWEEN 0 AND 2", name="ck_pitch_context_count"),
        sa.CheckConstraint("post_home_score >= 0 AND post_away_score >= 0", name="ck_pitch_context_score"),
    )


def downgrade():
    op.drop_table("pitch_context")
