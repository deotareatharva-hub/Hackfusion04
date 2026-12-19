
"""Add Google OAuth fields to users.

Revision ID: a91c7e2b4d60
Revises: 755554957a82
"""

from alembic import op
import sqlalchemy as sa


revision = "a91c7e2b4d60"
down_revision = "755554957a82"
branch_labels = None
depends_on = None


def upgrade():
    # Allow users to authenticate without a password.
    op.alter_column(
        "users",
        "hashed_password",
        existing_type=sa.String(length=255),
        nullable=True,
    )

    # Google account identifier.
    op.add_column(
        "users",
        sa.Column("google_sub", sa.String(length=255), nullable=True),
    )

    op.create_index(
        "ix_users_google_sub",
        "users",
        ["google_sub"],
        unique=True,
    )

    # Department assignment for department officers.
    op.add_column(
        "users",
        sa.Column("department_id", sa.Integer(), nullable=True),
    )

    op.create_foreign_key(
        "fk_users_department_id_departments",
        "users",
        "departments",
        ["department_id"],
        ["id"],
    )

    # Existing users will automatically receive is_active = true.
    op.add_column(
        "users",
        sa.Column(
            "is_active",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
    )


def downgrade():
    op.drop_column("users", "is_active")

    op.drop_constraint(
        "fk_users_department_id_departments",
        "users",
        type_="foreignkey",
    )

    op.drop_column("users", "department_id")

    op.drop_index("ix_users_google_sub", table_name="users")
    op.drop_column("users", "google_sub")

    op.alter_column(
        "users",
        "hashed_password",
        existing_type=sa.String(length=255),
        nullable=False,
    )
