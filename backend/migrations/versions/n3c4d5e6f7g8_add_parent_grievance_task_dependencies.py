"""Allow secondary department tasks to wait for the primary grievance workflow.

Revision ID: n3c4d5e6f7g8
Revises: m3b4c5d6e7f8
"""
from alembic import op
import sqlalchemy as sa


revision = "n3c4d5e6f7g8"
down_revision = "m3b4c5d6e7f8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "task_parent_dependencies",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("task_id", sa.Integer(), nullable=False),
        sa.Column("depends_on_grievance_id", sa.Integer(), nullable=False),
        sa.Column("created_by_user_id", sa.Integer(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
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
            name="fk_task_parent_dependencies_grievance_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["created_by_user_id"],
            ["users.id"],
            name="fk_task_parent_dependencies_created_by_user_id",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_task_parent_dependencies"),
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
        "ix_task_parent_dependencies_grievance_id",
        "task_parent_dependencies",
        ["depends_on_grievance_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_task_parent_dependencies_grievance_id",
        table_name="task_parent_dependencies",
    )
    op.drop_index(
        "ix_task_parent_dependencies_task_id",
        table_name="task_parent_dependencies",
    )
    op.drop_table("task_parent_dependencies")
