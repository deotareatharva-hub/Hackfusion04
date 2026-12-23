"""Persist officer AI resolution plans and checklist progress."""
from alembic import op
import sqlalchemy as sa

revision = "h7d8e9f012a3"
down_revision = "g6c7d8e9f012"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("resolutions", sa.Column("ai_recommendation", sa.JSON(), nullable=True))
    op.add_column("resolutions", sa.Column("ai_recommendation_generated_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("resolutions", "ai_recommendation_generated_at")
    op.drop_column("resolutions", "ai_recommendation")
