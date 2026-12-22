"""Add pending officer activation and encrypted automation outbox.

Revision ID: b9c0d1e2f3a4
Revises: c9d0e1f2a3b4
"""

from alembic import op
import sqlalchemy as sa

revision = "b9c0d1e2f3a4"
down_revision = "a7b8c9d0e1f2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "officers",
        sa.Column("activation_pending", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_table(
        "automation_outbox",
        sa.Column("event_id", sa.String(length=36), primary_key=True),
        sa.Column("event_type", sa.String(length=100), nullable=False),
        sa.Column("payload_encrypted", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="pending"),
        sa.Column("attempt_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_automation_outbox_event_type", "automation_outbox", ["event_type"])
    op.create_index("ix_automation_outbox_status", "automation_outbox", ["status"])


def downgrade() -> None:
    op.drop_index("ix_automation_outbox_status", table_name="automation_outbox")
    op.drop_index("ix_automation_outbox_event_type", table_name="automation_outbox")
    op.drop_table("automation_outbox")
    op.drop_column("officers", "activation_pending")
