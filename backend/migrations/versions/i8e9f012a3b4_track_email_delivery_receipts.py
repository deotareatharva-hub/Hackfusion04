"""Track n8n dispatch separately from confirmed email delivery.

Revision ID: i8e9f012a3b4
Revises: h7d8e9f012a3
"""

from alembic import op
import sqlalchemy as sa


revision = "i8e9f012a3b4"
down_revision = "h7d8e9f012a3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "automation_outbox",
        sa.Column("dispatched_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "automation_outbox",
        sa.Column("next_attempt_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "automation_outbox",
        sa.Column("delivery_attempt_id", sa.String(length=36), nullable=True),
    )
    op.create_index(
        "ix_automation_outbox_next_attempt_at",
        "automation_outbox",
        ["next_attempt_at"],
    )
    # Previous releases marked events delivered on webhook acceptance alone.
    # Preserve history without incorrectly claiming that Brevo sent the email.
    op.execute(
        sa.text(
            "UPDATE automation_outbox SET status = 'legacy_acknowledged' "
            "WHERE status = 'delivered'"
        )
    )


def downgrade() -> None:
    op.execute(
        sa.text(
            "UPDATE automation_outbox SET status = 'delivered' "
            "WHERE status = 'legacy_acknowledged'"
        )
    )
    op.drop_index(
        "ix_automation_outbox_next_attempt_at",
        table_name="automation_outbox",
    )
    op.drop_column("automation_outbox", "delivery_attempt_id")
    op.drop_column("automation_outbox", "next_attempt_at")
    op.drop_column("automation_outbox", "dispatched_at")
