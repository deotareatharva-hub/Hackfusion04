"""Add multi-department task coordination, dependencies and escalations.

Revision ID: l2a3b4c5d6e7
Revises: k1a2b3c4d5e6
"""

from alembic import op
import sqlalchemy as sa


revision = "l2a3b4c5d6e7"
down_revision = "k1a2b3c4d5e6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "grievance_tasks",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("grievance_id", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("department_id", sa.Integer(), nullable=False),
        sa.Column("assigned_officer_id", sa.Integer(), nullable=True),
        sa.Column("created_by_user_id", sa.Integer(), nullable=True),
        sa.Column("deadline", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="ready"),
        sa.Column("priority", sa.String(length=20), nullable=False, server_default="medium"),
        sa.Column("required_for_closure", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("completion_note", sa.Text(), nullable=True),
        sa.Column("completion_evidence", sa.JSON(), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_by_user_id", sa.Integer(), nullable=True),
        sa.Column("progress_revision", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_progress_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_transfer_locked", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("transfer_locked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("transfer_locked_reason", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(
            ["grievance_id"], ["grievances.id"],
            name="fk_grievance_tasks_grievance_id", ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["department_id"], ["departments.id"],
            name="fk_grievance_tasks_department_id", ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["assigned_officer_id"], ["users.id"],
            name="fk_grievance_tasks_assigned_officer_id", ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["created_by_user_id"], ["users.id"],
            name="fk_grievance_tasks_created_by_user_id", ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["completed_by_user_id"], ["users.id"],
            name="fk_grievance_tasks_completed_by_user_id", ondelete="SET NULL",
        ),
        sa.CheckConstraint(
            "status IN ('blocked', 'ready', 'in_progress', 'completed', 'cancelled')",
            name="ck_grievance_tasks_status",
        ),
        sa.CheckConstraint(
            "priority IN ('low', 'medium', 'high', 'critical')",
            name="ck_grievance_tasks_priority",
        ),
        sa.CheckConstraint("progress_revision >= 0", name="ck_grievance_tasks_progress_revision"),
    )
    op.create_index("ix_grievance_tasks_grievance_id", "grievance_tasks", ["grievance_id"])
    op.create_index("ix_grievance_tasks_department_id", "grievance_tasks", ["department_id"])
    op.create_index("ix_grievance_tasks_assigned_officer_id", "grievance_tasks", ["assigned_officer_id"])
    op.create_index("ix_grievance_tasks_deadline", "grievance_tasks", ["deadline"])
    op.create_index("ix_grievance_tasks_status", "grievance_tasks", ["status"])

    op.create_table(
        "task_dependencies",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("task_id", sa.Integer(), nullable=False),
        sa.Column("depends_on_task_id", sa.Integer(), nullable=False),
        sa.Column("created_by_user_id", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(
            ["task_id"], ["grievance_tasks.id"],
            name="fk_task_dependencies_task_id", ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["depends_on_task_id"], ["grievance_tasks.id"],
            name="fk_task_dependencies_depends_on_task_id", ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["created_by_user_id"], ["users.id"],
            name="fk_task_dependencies_created_by_user_id", ondelete="SET NULL",
        ),
        sa.UniqueConstraint("task_id", "depends_on_task_id", name="uq_task_dependencies_pair"),
        sa.CheckConstraint("task_id <> depends_on_task_id", name="ck_task_dependencies_not_self"),
    )
    op.create_index("ix_task_dependencies_task_id", "task_dependencies", ["task_id"])
    op.create_index("ix_task_dependencies_depends_on_task_id", "task_dependencies", ["depends_on_task_id"])

    op.create_table(
        "task_transfer_history",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("task_id", sa.Integer(), nullable=False),
        sa.Column("from_department_id", sa.Integer(), nullable=False),
        sa.Column("to_department_id", sa.Integer(), nullable=False),
        sa.Column("transferred_by_user_id", sa.Integer(), nullable=True),
        sa.Column("transfer_reason", sa.Text(), nullable=False),
        sa.Column("progress_revision_at_transfer", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(
            ["task_id"], ["grievance_tasks.id"],
            name="fk_task_transfer_history_task_id", ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["from_department_id"], ["departments.id"],
            name="fk_task_transfer_history_from_department_id", ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["to_department_id"], ["departments.id"],
            name="fk_task_transfer_history_to_department_id", ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["transferred_by_user_id"], ["users.id"],
            name="fk_task_transfer_history_transferred_by_user_id", ondelete="SET NULL",
        ),
        sa.CheckConstraint(
            "from_department_id <> to_department_id",
            name="ck_task_transfer_history_different_departments",
        ),
        sa.CheckConstraint(
            "progress_revision_at_transfer >= 0",
            name="ck_task_transfer_history_progress_revision",
        ),
    )
    op.create_index("ix_task_transfer_history_task_id", "task_transfer_history", ["task_id"])
    op.create_index("ix_task_transfer_history_from_department_id", "task_transfer_history", ["from_department_id"])
    op.create_index("ix_task_transfer_history_to_department_id", "task_transfer_history", ["to_department_id"])

    op.create_table(
        "task_escalations",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("task_id", sa.Integer(), nullable=False),
        sa.Column("escalation_type", sa.String(length=30), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("transfer_path", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="open"),
        sa.Column("assigned_to_user_id", sa.Integer(), nullable=True),
        sa.Column("decision_by_user_id", sa.Integer(), nullable=True),
        sa.Column("final_department_id", sa.Integer(), nullable=True),
        sa.Column("decision_reason", sa.Text(), nullable=True),
        sa.Column("detected_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(
            ["task_id"], ["grievance_tasks.id"],
            name="fk_task_escalations_task_id", ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["assigned_to_user_id"], ["users.id"],
            name="fk_task_escalations_assigned_to_user_id", ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["decision_by_user_id"], ["users.id"],
            name="fk_task_escalations_decision_by_user_id", ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["final_department_id"], ["departments.id"],
            name="fk_task_escalations_final_department_id", ondelete="RESTRICT",
        ),
        sa.CheckConstraint(
            "escalation_type IN ('handoff_loop', 'ownership_dispute', 'deadline_breach', "
            "'dependency_blocked', 'manual')",
            name="ck_task_escalations_type",
        ),
        sa.CheckConstraint(
            "status IN ('open', 'acknowledged', 'resolved', 'dismissed')",
            name="ck_task_escalations_status",
        ),
    )
    op.create_index("ix_task_escalations_task_id", "task_escalations", ["task_id"])
    op.create_index("ix_task_escalations_status", "task_escalations", ["status"])
    op.create_index("ix_task_escalations_assigned_to_user_id", "task_escalations", ["assigned_to_user_id"])

    op.add_column("notifications", sa.Column("task_id", sa.Integer(), nullable=True))
    op.create_foreign_key(
        "fk_notifications_task_id_grievance_tasks",
        "notifications", "grievance_tasks",
        ["task_id"], ["id"], ondelete="SET NULL",
    )
    op.create_index("ix_notifications_task_id", "notifications", ["task_id"])

    op.add_column("audit_logs", sa.Column("task_id", sa.Integer(), nullable=True))
    op.create_foreign_key(
        "fk_audit_logs_task_id_grievance_tasks",
        "audit_logs", "grievance_tasks",
        ["task_id"], ["id"], ondelete="SET NULL",
    )
    op.create_index("ix_audit_logs_task_id", "audit_logs", ["task_id"])


def downgrade() -> None:
    op.drop_index("ix_audit_logs_task_id", table_name="audit_logs")
    op.drop_constraint("fk_audit_logs_task_id_grievance_tasks", "audit_logs", type_="foreignkey")
    op.drop_column("audit_logs", "task_id")

    op.drop_index("ix_notifications_task_id", table_name="notifications")
    op.drop_constraint("fk_notifications_task_id_grievance_tasks", "notifications", type_="foreignkey")
    op.drop_column("notifications", "task_id")

    op.drop_index("ix_task_escalations_assigned_to_user_id", table_name="task_escalations")
    op.drop_index("ix_task_escalations_status", table_name="task_escalations")
    op.drop_index("ix_task_escalations_task_id", table_name="task_escalations")
    op.drop_table("task_escalations")

    op.drop_index("ix_task_transfer_history_to_department_id", table_name="task_transfer_history")
    op.drop_index("ix_task_transfer_history_from_department_id", table_name="task_transfer_history")
    op.drop_index("ix_task_transfer_history_task_id", table_name="task_transfer_history")
    op.drop_table("task_transfer_history")

    op.drop_index("ix_task_dependencies_depends_on_task_id", table_name="task_dependencies")
    op.drop_index("ix_task_dependencies_task_id", table_name="task_dependencies")
    op.drop_table("task_dependencies")

    op.drop_index("ix_grievance_tasks_status", table_name="grievance_tasks")
    op.drop_index("ix_grievance_tasks_deadline", table_name="grievance_tasks")
    op.drop_index("ix_grievance_tasks_assigned_officer_id", table_name="grievance_tasks")
    op.drop_index("ix_grievance_tasks_department_id", table_name="grievance_tasks")
    op.drop_index("ix_grievance_tasks_grievance_id", table_name="grievance_tasks")
    op.drop_table("grievance_tasks")
