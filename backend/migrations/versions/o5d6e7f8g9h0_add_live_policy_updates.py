"""Add live policy/schema updates, work orders and policy answers.

Revision ID: o5d6e7f8g9h0
Revises: n4c5d6e7f8g9
"""
from alembic import op
import sqlalchemy as sa


revision = "o5d6e7f8g9h0"
down_revision = "n4c5d6e7f8g9"
branch_labels = None
depends_on = None


def _now(name):
    return sa.Column(name, sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())


def upgrade() -> None:
    op.create_table(
        "policy_updates",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("checksum", sa.String(length=64), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("applied_by_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        _now("created_at"),
    )
    op.create_index(
        "uq_policy_updates_applied_version", "policy_updates", ["version"], unique=True,
        postgresql_where=sa.text("status = 'applied'"), sqlite_where=sa.text("status = 'applied'"),
    )
    op.create_table(
        "grievance_work_orders",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("grievance_id", sa.Integer(), sa.ForeignKey("grievances.id", ondelete="CASCADE"), nullable=False),
        sa.Column("department_id", sa.Integer(), sa.ForeignKey("departments.id"), nullable=True),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("policy_version", sa.Integer(), nullable=False),
        _now("updated_at"),
        sa.UniqueConstraint("grievance_id", name="uq_work_order_grievance"),
    )
    op.create_table(
        "grievance_policy_answers",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("grievance_id", sa.Integer(), sa.ForeignKey("grievances.id", ondelete="CASCADE"), nullable=False),
        sa.Column("field_key", sa.String(length=50), nullable=False),
        sa.Column("value", sa.String(length=500), nullable=False),
        _now("created_at"),
        sa.UniqueConstraint("grievance_id", "field_key", name="uq_policy_answer_field"),
    )
    op.create_index("ix_grievance_policy_answers_grievance_id", "grievance_policy_answers", ["grievance_id"])


def downgrade() -> None:
    op.drop_table("grievance_policy_answers")
    op.drop_table("grievance_work_orders")
    op.drop_table("policy_updates")
