"""Merge citizen evidence and staff-invitation migration branches.

Revision ID: a7b8c9d0e1f2
Revises: e7f8a9b0c1d2, 9f0a1b2c3d4e
"""

from typing import Sequence, Union

from alembic import op


revision: str = "a7b8c9d0e1f2"
down_revision: Union[str, Sequence[str], None] = (
    "e7f8a9b0c1d2",
    "9f0a1b2c3d4e",
)
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Merge the two migration branches; both parent migrations do the work."""
    pass


def downgrade() -> None:
    """No schema changes are introduced by this merge revision."""
    pass
