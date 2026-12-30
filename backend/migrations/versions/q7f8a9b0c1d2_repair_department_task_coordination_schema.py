"""Repair schema drift in department task coordination.

Revision ID: q7f8a9b0c1d2
Revises: l2a3b4c5d6e7
"""

from alembic import op
import sqlalchemy as sa


revision = "q7f8a9b0c1d2"
down_revision = "l2a3b4c5d6e7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # The API/model already supports these workflow states, but the original
    # migration's CHECK constraint did not allow them.
    op.drop_constraint(
        "ck_grievance_tasks_status",
        "grievance_tasks",
        type_="check",
    )
    op.create_check_constraint(
        "ck_grievance_tasks_status",
        "grievance_tasks",
        "status IN ('blocked', 'ready', 'in_progress', "
        "'awaiting_department', 'rework_required', 'completed', 'cancelled')",
    )

    # Completion submitted by an officer is not the same as completion
    # approved by the department administrator.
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

    # Parent-workflow dependencies are queried by task_dependencies_complete()
    # and released when the primary grievance workflow is approved.
    op.create_table(
        "task_parent_dependencies",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("task_id", sa.Integer(), nullable=False),
        sa.Column("depends_on_grievance_id", sa.Integer(), nullable=False),
        sa.Column("created_by_user_id", sa.Integer(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.ForeignKeyConstraint(
            ["task_id"],
            ["grievance_tasks.id"],
            name="fk_task_parent_dependencies_task_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["depends_on_grievance_id"],
            ["grievances.id"],
            name="fk_task_parent_dependencies_depends_on_grievance_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["created_by_user_id"],
            ["users.id"],
            name="fk_task_parent_dependencies_created_by_user_id",
            ondelete="SET NULL",
        ),
        sa.UniqueConstraint(
            "task_id",
            "depends_on_grievance_id",
            name="uq_task_parent_dependencies_pair",
        ),
    )
    op.create_index(
        "ix_task_parent_dependencies_task_id",
        "task_parent_dependencies",
        ["task_id"],
    )
    op.create_index(
        "ix_task_parent_dependencies_depends_on_grievance_id",
        "task_parent_dependencies",
        ["depends_on_grievance_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_task_parent_dependencies_depends_on_grievance_id",
        table_name="task_parent_dependencies",
    )
    op.drop_index(
        "ix_task_parent_dependencies_task_id",
        table_name="task_parent_dependencies",
    )
    op.drop_table("task_parent_dependencies")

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
