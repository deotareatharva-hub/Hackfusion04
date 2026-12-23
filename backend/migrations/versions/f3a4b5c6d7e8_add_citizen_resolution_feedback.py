"""Add citizen resolution ratings and additional-work requests.

Revision ID: f3a4b5c6d7e8
Revises: d7e8f9a0b1c2
"""

from alembic import op
import sqlalchemy as sa


revision = "f3a4b5c6d7e8"
down_revision = "d7e8f9a0b1c2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("resolutions", sa.Column("citizen_rating", sa.Integer(), nullable=True))
    op.add_column("resolutions", sa.Column("citizen_rework_note", sa.Text(), nullable=True))
    op.add_column("resolutions", sa.Column("citizen_rework_requested_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("resolutions", sa.Column("citizen_rework_requested_by_user_id", sa.Integer(), nullable=True))
    op.add_column("resolutions", sa.Column("citizen_rework_count", sa.Integer(), nullable=False, server_default="0"))
    op.create_foreign_key(
        "fk_resolutions_citizen_rework_requested_by_user_id_users",
        "resolutions",
        "users",
        ["citizen_rework_requested_by_user_id"],
        ["id"],
    )
    op.create_check_constraint(
        "ck_resolutions_citizen_rating",
        "resolutions",
        "citizen_rating IS NULL OR citizen_rating BETWEEN 1 AND 5",
    )


def downgrade() -> None:
    op.drop_constraint("ck_resolutions_citizen_rating", "resolutions", type_="check")
    op.drop_constraint(
        "fk_resolutions_citizen_rework_requested_by_user_id_users",
        "resolutions",
        type_="foreignkey",
    )
    op.drop_column("resolutions", "citizen_rework_count")
    op.drop_column("resolutions", "citizen_rework_requested_by_user_id")
    op.drop_column("resolutions", "citizen_rework_requested_at")
    op.drop_column("resolutions", "citizen_rework_note")
    op.drop_column("resolutions", "citizen_rating")
