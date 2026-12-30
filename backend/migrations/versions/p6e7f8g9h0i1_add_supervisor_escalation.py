"""Add supervisor profiles and idempotent grievance escalation history.

Revision ID: p6e7f8g9h0i1
Revises: o5d6e7f8g9h0
"""
from alembic import op
import sqlalchemy as sa

revision = "p6e7f8g9h0i1"
down_revision = "o5d6e7f8g9h0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "supervisors",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("department_id", sa.Integer(), sa.ForeignKey("departments.id"), nullable=False),
        sa.Column("created_by_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_supervisors_department_id", "supervisors", ["department_id"])
    op.create_table(
        "grievance_escalations",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("grievance_id", sa.Integer(), sa.ForeignKey("grievances.id", ondelete="CASCADE"), nullable=False),
        sa.Column("trigger_key", sa.String(160), nullable=False),
        sa.Column("trigger_type", sa.String(30), nullable=False),
        sa.Column("from_level", sa.String(30), nullable=False),
        sa.Column("to_level", sa.String(30), nullable=False),
        sa.Column("previous_owner_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("new_owner_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("previous_deadline", sa.DateTime(timezone=True), nullable=True),
        sa.Column("next_deadline", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("trigger_key", name="uq_grievance_escalation_trigger_key"),
    )
    op.create_index("ix_grievance_escalations_grievance_id", "grievance_escalations", ["grievance_id"])
    op.create_index("ix_grievance_escalations_new_owner_user_id", "grievance_escalations", ["new_owner_user_id"])


def downgrade() -> None:
    op.drop_table("grievance_escalations")
    op.drop_index("ix_supervisors_department_id", table_name="supervisors")
    op.drop_table("supervisors")
