"""Add citizen drafts and idempotent grievance submission attempts.

Revision ID: n4c5d6e7f8g9
Revises: n3c4d5e6f7g8
"""
from alembic import op
import sqlalchemy as sa


revision = "n4c5d6e7f8g9"
down_revision = "n3c4d5e6f7g8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "grievance_drafts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("citizen_id", sa.Integer(), nullable=False),
        sa.Column("data", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["citizen_id"], ["users.id"], name="fk_grievance_drafts_citizen_id", ondelete="CASCADE"),
    )
    op.create_index("ix_grievance_drafts_citizen_id", "grievance_drafts", ["citizen_id"])
    op.create_index("ix_grievance_drafts_updated_at", "grievance_drafts", ["updated_at"])

    op.create_table(
        "submission_attempts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("citizen_id", sa.Integer(), nullable=False),
        sa.Column("idempotency_key", sa.String(length=128), nullable=False),
        sa.Column("payload_hash", sa.String(length=64), nullable=False),
        sa.Column("grievance_id", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["citizen_id"], ["users.id"], name="fk_submission_attempts_citizen_id", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["grievance_id"], ["grievances.id"], name="fk_submission_attempts_grievance_id", ondelete="SET NULL"),
        sa.UniqueConstraint("citizen_id", "idempotency_key", name="uq_submission_attempt_citizen_key"),
    )
    op.create_index("ix_submission_attempts_citizen_id", "submission_attempts", ["citizen_id"])
    op.create_index("ix_submission_attempts_grievance_id", "submission_attempts", ["grievance_id"])


def downgrade() -> None:
    op.drop_index("ix_submission_attempts_grievance_id", table_name="submission_attempts")
    op.drop_index("ix_submission_attempts_citizen_id", table_name="submission_attempts")
    op.drop_table("submission_attempts")
    op.drop_index("ix_grievance_drafts_updated_at", table_name="grievance_drafts")
    op.drop_index("ix_grievance_drafts_citizen_id", table_name="grievance_drafts")
    op.drop_table("grievance_drafts")
