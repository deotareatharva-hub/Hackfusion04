"""Track Human Review ownership and audit history.

Revision ID: j9f1a2b3c4d5
Revises: a7b8c9d0e1f2, i8e9f012a3b4
"""
from alembic import op
import sqlalchemy as sa


revision = "j9f1a2b3c4d5"
down_revision = ("a7b8c9d0e1f2", "i8e9f012a3b4")
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "grievances",
        sa.Column("review_assigned_to_user_id", sa.Integer(), nullable=True),
    )
    op.add_column(
        "grievances",
        sa.Column("review_assigned_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "grievances",
        sa.Column(
            "review_stage",
            sa.String(length=30),
            nullable=False,
            server_default="queued",
        ),
    )
    op.add_column(
        "grievances",
        sa.Column(
            "review_history",
            sa.JSON(),
            nullable=False,
            server_default=sa.text("'[]'"),
        ),
    )
    op.create_foreign_key(
        "fk_grievances_review_assigned_to_user_id_users",
        "grievances",
        "users",
        ["review_assigned_to_user_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(
        "ix_grievances_review_assigned_to_user_id",
        "grievances",
        ["review_assigned_to_user_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_grievances_review_assigned_to_user_id",
        table_name="grievances",
    )
    op.drop_constraint(
        "fk_grievances_review_assigned_to_user_id_users",
        "grievances",
        type_="foreignkey",
    )
    op.drop_column("grievances", "review_history")
    op.drop_column("grievances", "review_stage")
    op.drop_column("grievances", "review_assigned_at")
    op.drop_column("grievances", "review_assigned_to_user_id")
