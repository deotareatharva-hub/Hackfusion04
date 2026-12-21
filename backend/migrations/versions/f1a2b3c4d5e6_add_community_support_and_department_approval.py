"""Add community-supported grievances and department resolution approval.

Revision ID: f1a2b3c4d5e6
Revises: e8f9a0b1c2d3
"""

from alembic import op
import sqlalchemy as sa


revision = "f1a2b3c4d5e6"
down_revision = "e8f9a0b1c2d3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "grievance_supporters",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("grievance_id", sa.Integer(), sa.ForeignKey("grievances.id", ondelete="CASCADE"), nullable=False),
        sa.Column("citizen_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.UniqueConstraint("grievance_id", "citizen_id", name="uq_grievance_supporter"),
    )
    op.create_index("ix_grievance_supporters_grievance_id", "grievance_supporters", ["grievance_id"])
    op.create_index("ix_grievance_supporters_citizen_id", "grievance_supporters", ["citizen_id"])

    op.add_column("resolutions", sa.Column("department_approved_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("resolutions", sa.Column("department_approved_by_user_id", sa.Integer(), nullable=True))
    op.add_column("resolutions", sa.Column("department_review_note", sa.Text(), nullable=True))
    op.create_foreign_key(
        "fk_resolutions_department_approved_by_user_id_users",
        "resolutions", "users", ["department_approved_by_user_id"], ["id"],
    )
    op.drop_constraint("ck_resolutions_status", "resolutions", type_="check")
    op.create_check_constraint(
        "ck_resolutions_status",
        "resolutions",
        "status IN ('assigned', 'in_progress', 'awaiting_department', 'awaiting_citizen', 'resolved')",
    )


def downgrade() -> None:
    op.execute("UPDATE resolutions SET status = 'awaiting_citizen' WHERE status = 'awaiting_department'")
    op.drop_constraint("ck_resolutions_status", "resolutions", type_="check")
    op.create_check_constraint(
        "ck_resolutions_status", "resolutions",
        "status IN ('assigned', 'in_progress', 'awaiting_citizen', 'resolved')",
    )
    op.drop_constraint("fk_resolutions_department_approved_by_user_id_users", "resolutions", type_="foreignkey")
    op.drop_column("resolutions", "department_review_note")
    op.drop_column("resolutions", "department_approved_by_user_id")
    op.drop_column("resolutions", "department_approved_at")
    op.drop_index("ix_grievance_supporters_citizen_id", table_name="grievance_supporters")
    op.drop_index("ix_grievance_supporters_grievance_id", table_name="grievance_supporters")
    op.drop_table("grievance_supporters")
