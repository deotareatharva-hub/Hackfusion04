"""Add department review and rework lifecycle to departmental tasks.

Revision ID: m3b4c5d6e7f8
Revises: l2a3b4c5d6e7
"""

from alembic import op
import sqlalchemy as sa


revision = "m3b4c5d6e7f8"
down_revision = "l2a3b4c5d6e7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_constraint(
        "ck_grievance_tasks_status",
        "grievance_tasks",
        type_="check",
    )
    op.create_check_constraint(
        "ck_grievance_tasks_status",
        "grievance_tasks",
        "status IN ('blocked', 'ready', 'in_progress', 'awaiting_department', "
        "'rework_required', 'completed', 'cancelled')",
    )

    op.add_column(
        "grievance_tasks",
        sa.Column("completion_submitted_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "grievance_tasks",
        sa.Column("completion_submitted_by_user_id", sa.Integer(), nullable=True),
    )
    op.create_foreign_key(
        "fk_grievance_tasks_completion_submitted_by_user_id",
        "grievance_tasks",
        "users",
        ["completion_submitted_by_user_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.add_column(
        "grievance_tasks",
        sa.Column("department_review_note", sa.Text(), nullable=True),
    )
    op.add_column(
        "grievance_tasks",
        sa.Column("department_reviewed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "grievance_tasks",
        sa.Column("department_reviewed_by_user_id", sa.Integer(), nullable=True),
    )
    op.create_foreign_key(
        "fk_grievance_tasks_department_reviewed_by_user_id",
        "grievance_tasks",
        "users",
        ["department_reviewed_by_user_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    # Re-map tasks still under review to in_progress before restoring the
    # previous check constraint. Existing completed tasks are not modified.
    op.execute(
        "UPDATE grievance_tasks SET status = 'in_progress' "
        "WHERE status IN ('awaiting_department', 'rework_required')"
    )
    op.drop_constraint(
        "ck_grievance_tasks_status",
        "grievance_tasks",
        type_="check",
    )
    op.create_check_constraint(
        "ck_grievance_tasks_status",
        "grievance_tasks",
        "status IN ('blocked', 'ready', 'in_progress', 'completed', 'cancelled')",
    )

    op.drop_constraint(
        "fk_grievance_tasks_department_reviewed_by_user_id",
        "grievance_tasks",
        type_="foreignkey",
    )
    op.drop_column("grievance_tasks", "department_reviewed_by_user_id")
    op.drop_column("grievance_tasks", "department_reviewed_at")
    op.drop_column("grievance_tasks", "department_review_note")

    op.drop_constraint(
        "fk_grievance_tasks_completion_submitted_by_user_id",
        "grievance_tasks",
        type_="foreignkey",
    )
    op.drop_column("grievance_tasks", "completion_submitted_by_user_id")
    op.drop_column("grievance_tasks", "completion_submitted_at")
