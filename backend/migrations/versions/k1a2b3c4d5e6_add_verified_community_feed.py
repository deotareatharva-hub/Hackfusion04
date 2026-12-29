"""Add verified local community posts and citizen feedback."""
from alembic import op
import sqlalchemy as sa

revision = "k1a2b3c4d5e6"
down_revision = "j9f1a2b3c4d5"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "community_posts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("resolution_id", sa.Integer(), sa.ForeignKey("resolutions.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("grievance_id", sa.Integer(), sa.ForeignKey("grievances.id", ondelete="CASCADE"), nullable=False),
        sa.Column("published_by_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("is_hidden", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_community_posts_resolution_id", "community_posts", ["resolution_id"])
    op.create_index("ix_community_posts_grievance_id", "community_posts", ["grievance_id"])
    op.create_table(
        "community_feedback",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("post_id", sa.Integer(), sa.ForeignKey("community_posts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("citizen_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("vote", sa.String(30), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("post_id", "citizen_id", name="uq_community_feedback_post_citizen"),
        sa.CheckConstraint("vote IN ('helpful', 'not_satisfactory')", name="ck_community_feedback_vote"),
    )
    op.create_index("ix_community_feedback_post_id", "community_feedback", ["post_id"])
    op.create_index("ix_community_feedback_citizen_id", "community_feedback", ["citizen_id"])


def downgrade() -> None:
    op.drop_index("ix_community_feedback_citizen_id", table_name="community_feedback")
    op.drop_index("ix_community_feedback_post_id", table_name="community_feedback")
    op.drop_table("community_feedback")
    op.drop_index("ix_community_posts_grievance_id", table_name="community_posts")
    op.drop_index("ix_community_posts_resolution_id", table_name="community_posts")
    op.drop_table("community_posts")
