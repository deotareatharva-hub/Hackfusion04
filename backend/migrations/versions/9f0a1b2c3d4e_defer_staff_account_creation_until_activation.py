"""Store staff invite details before creating the staff account.

Revision ID: 9f0a1b2c3d4e
Revises: f1a2b3c4d5e6
"""

from alembic import op
import sqlalchemy as sa


revision = "9f0a1b2c3d4e"
down_revision = "f1a2b3c4d5e6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("staff_invitations", sa.Column("email", sa.String(length=150), nullable=True))
    op.add_column("staff_invitations", sa.Column("full_name", sa.String(length=100), nullable=True))
    op.add_column("staff_invitations", sa.Column("role", sa.String(length=30), nullable=True))
    op.add_column("staff_invitations", sa.Column("department_id", sa.Integer(), nullable=True))

    # Preserve existing pending and accepted invitations during the transition.
    op.execute(
        """
        UPDATE staff_invitations AS invitations
        SET
            email = users.email,
            full_name = users.full_name,
            role = users.role,
            department_id = COALESCE(
                users.department_id,
                department_admins.department_id,
                officers.department_id
            )
        FROM users
        LEFT JOIN department_admins
            ON department_admins.user_id = users.id
        LEFT JOIN officers
            ON officers.user_id = users.id
        WHERE invitations.user_id = users.id
        """
    )

    op.create_foreign_key(
        "fk_staff_invitations_department_id_departments",
        "staff_invitations",
        "departments",
        ["department_id"],
        ["id"],
    )
    op.create_index("ix_staff_invitations_email", "staff_invitations", ["email"])
    op.alter_column("staff_invitations", "user_id", existing_type=sa.Integer(), nullable=True)
    op.alter_column("staff_invitations", "email", existing_type=sa.String(length=150), nullable=False)
    op.alter_column("staff_invitations", "full_name", existing_type=sa.String(length=100), nullable=False)
    op.alter_column("staff_invitations", "role", existing_type=sa.String(length=30), nullable=False)
    op.alter_column("staff_invitations", "department_id", existing_type=sa.Integer(), nullable=False)


def downgrade() -> None:
    # New-style pending invitations have no users row and cannot be represented
    # by the old schema, so discard only those invitations on downgrade.
    op.execute("DELETE FROM staff_invitations WHERE user_id IS NULL")
    op.alter_column("staff_invitations", "user_id", existing_type=sa.Integer(), nullable=False)
    op.drop_index("ix_staff_invitations_email", table_name="staff_invitations")
    op.drop_constraint(
        "fk_staff_invitations_department_id_departments",
        "staff_invitations",
        type_="foreignkey",
    )
    op.drop_column("staff_invitations", "department_id")
    op.drop_column("staff_invitations", "role")
    op.drop_column("staff_invitations", "full_name")
    op.drop_column("staff_invitations", "email")
