"""Add manual grievance assignment, resolution proof and notifications.

Revision ID: d5e6f7a8b9c0
Revises: c2f7b84a91d3
"""

from alembic import op
import sqlalchemy as sa


revision = "d5e6f7a8b9c0"
down_revision = "c2f7b84a91d3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "resolutions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("grievance_id", sa.Integer(), sa.ForeignKey("grievances.id", ondelete="CASCADE"), nullable=False),
        sa.Column("assigned_officer_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("assigned_by_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False, server_default="assigned"),
        sa.Column("resolution_message", sa.Text(), nullable=True),
        sa.Column("start_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_by_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("citizen_confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("citizen_confirmed_by_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.UniqueConstraint("grievance_id", name="uq_resolutions_grievance_id"),
        sa.CheckConstraint(
            "status IN ('assigned', 'in_progress', 'awaiting_citizen', 'resolved')",
            name="ck_resolutions_status",
        ),
    )
    op.create_index("ix_resolutions_grievance_id", "resolutions", ["grievance_id"])
    op.create_index("ix_resolutions_assigned_officer_id", "resolutions", ["assigned_officer_id"])

    op.create_table(
        "resolution_photos",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("resolution_id", sa.Integer(), sa.ForeignKey("resolutions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("photo_type", sa.String(length=10), nullable=False),
        sa.Column("file_name", sa.String(length=255), nullable=False),
        sa.Column("content_type", sa.String(length=100), nullable=False),
        sa.Column("file_size", sa.Integer(), nullable=False),
        sa.Column("file_data", sa.LargeBinary(), nullable=False),
        sa.Column("uploaded_by_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("uploaded_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.UniqueConstraint("resolution_id", "photo_type", name="uq_resolution_photo_type"),
        sa.CheckConstraint("photo_type IN ('before', 'after')", name="ck_resolution_photos_type"),
    )
    op.create_index("ix_resolution_photos_resolution_id", "resolution_photos", ["resolution_id"])

    op.create_table(
        "notifications",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("grievance_id", sa.Integer(), sa.ForeignKey("grievances.id", ondelete="SET NULL"), nullable=True),
        sa.Column("type", sa.String(length=30), nullable=False, server_default="status"),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("message", sa.String(length=1000), nullable=False),
        sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )
    op.create_index("ix_notifications_user_id", "notifications", ["user_id"])
    op.create_index("ix_notifications_grievance_id", "notifications", ["grievance_id"])


def downgrade() -> None:
    op.drop_index("ix_notifications_grievance_id", table_name="notifications")
    op.drop_index("ix_notifications_user_id", table_name="notifications")
    op.drop_table("notifications")

    op.drop_index("ix_resolution_photos_resolution_id", table_name="resolution_photos")
    op.drop_table("resolution_photos")

    op.drop_index("ix_resolutions_assigned_officer_id", table_name="resolutions")
    op.drop_index("ix_resolutions_grievance_id", table_name="resolutions")
    op.drop_table("resolutions")
