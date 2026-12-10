"""Store KBO vector measurements and separate pitch-less PA counts."""

from alembic import op
import sqlalchemy as sa

revision = "0004"
down_revision = "0003"

VECTORS = ("release_y_cm", "vx_mps", "vy_mps", "vz_mps", "ax_mps2", "ay_mps2", "az_mps2")


def upgrade():
    for column in VECTORS:
        op.add_column("tracking_data", sa.Column(column, sa.Numeric(9, 3)))
    op.add_column("etl_runs", sa.Column("non_pitch_count", sa.Integer, nullable=False, server_default="0"))


def downgrade():
    raise RuntimeError("Vector measurements must be retained. Restore the backup into a separate database.")
