"""Add dense vectors to historical grievance records.

Revision ID: b8c9d0e1f2a3
Revises: a7b8c9d0e1f2
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from pgvector.sqlalchemy import Vector

revision: str = "b8c9d0e1f2a3"
down_revision: Union[str, Sequence[str], None] = "a7b8c9d0e1f2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")
    op.add_column(
        "grievance_history",
        sa.Column("embedding", Vector(768), nullable=True),
    )
    op.add_column(
        "grievance_history",
        sa.Column("embedding_model", sa.String(length=100), nullable=True),
    )
    op.create_index(
        "ix_grievance_history_embedding_hnsw",
        "grievance_history",
        ["embedding"],
        unique=False,
        postgresql_using="hnsw",
        postgresql_ops={"embedding": "vector_cosine_ops"},
    )


def downgrade() -> None:
    op.drop_index("ix_grievance_history_embedding_hnsw", table_name="grievance_history")
    op.drop_column("grievance_history", "embedding_model")
    op.drop_column("grievance_history", "embedding")
    # Do not drop the shared pgvector extension; other application tables may use it.
