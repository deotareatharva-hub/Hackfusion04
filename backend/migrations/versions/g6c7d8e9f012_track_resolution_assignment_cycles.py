"""Track the current officer assignment cycle for fair performance scoring.

Revision ID: g6c7d8e9f012
Revises: f4b5c6d7e8f9
"""

from alembic import op
import sqlalchemy as sa


revision = "g6c7d8e9f012"
down_revision = "f4b5c6d7e8f9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "resolutions",
        sa.Column("assigned_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.execute(
        "UPDATE resolutions SET assigned_at = COALESCE(citizen_rework_requested_at, created_at) "
        "WHERE assigned_at IS NULL"
    )
    op.alter_column(
        "resolutions",
        "assigned_at",
        existing_type=sa.DateTime(timezone=True),
        nullable=False,
        server_default=sa.text("now()"),
    )


def downgrade() -> None:
    op.drop_column("resolutions", "assigned_at")
