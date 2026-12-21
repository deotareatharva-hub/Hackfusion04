"""Add agent evidence and System Admin review audit fields to grievances.

Revision ID: e8f9a0b1c2d3
Revises: d5e6f7a8b9c0
"""
from alembic import op
import sqlalchemy as sa


revision = "e8f9a0b1c2d3"
down_revision = "d5e6f7a8b9c0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("grievances", sa.Column("ai_review_data", sa.JSON(), nullable=True))
    op.add_column("grievances", sa.Column("reviewed_by_user_id", sa.Integer(), nullable=True))
    op.add_column("grievances", sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("grievances", sa.Column("review_note", sa.Text(), nullable=True))
    op.create_foreign_key(
        "fk_grievances_reviewed_by_user_id_users",
        "grievances",
        "users",
        ["reviewed_by_user_id"],
        ["id"],
    )


def downgrade() -> None:
    op.drop_constraint(
        "fk_grievances_reviewed_by_user_id_users",
        "grievances",
        type_="foreignkey",
    )
    op.drop_column("grievances", "review_note")
    op.drop_column("grievances", "reviewed_at")
    op.drop_column("grievances", "reviewed_by_user_id")
    op.drop_column("grievances", "ai_review_data")
