from sqlalchemy import (
    Boolean, CheckConstraint, Column, DateTime, ForeignKey, Integer, JSON,
    LargeBinary, String, Text, UniqueConstraint,
)
from sqlalchemy.sql import func

from app.database import Base


class Resolution(Base):
    __tablename__ = "resolutions"
    __table_args__ = (
        CheckConstraint(
            "status IN ('assigned', 'in_progress', 'awaiting_department', 'awaiting_citizen', 'resolved')",
            name="ck_resolutions_status",
        ),
        CheckConstraint(
            "citizen_rating IS NULL OR citizen_rating BETWEEN 1 AND 5",
            name="ck_resolutions_citizen_rating",
        ),
    )

    id = Column(Integer, primary_key=True)
    grievance_id = Column(
        Integer, ForeignKey("grievances.id", ondelete="CASCADE"),
        nullable=False, unique=True,
    )
    assigned_officer_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    assigned_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    # Tracks the current officer's assignment cycle; reassignment/rework resets this timestamp.
    assigned_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    ai_recommendation = Column(JSON, nullable=True)
    ai_recommendation_generated_at = Column(DateTime(timezone=True), nullable=True)
    status = Column(String(30), nullable=False, default="assigned", server_default="assigned")
    resolution_message = Column(Text, nullable=True)
    citizen_feedback = Column(Text, nullable=True)
    citizen_rating = Column(Integer, nullable=True)
    citizen_rework_note = Column(Text, nullable=True)
    citizen_rework_requested_at = Column(DateTime(timezone=True), nullable=True)
    citizen_rework_requested_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    citizen_rework_count = Column(Integer, nullable=False, default=0, server_default="0")
    start_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    completed_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    department_approved_at = Column(DateTime(timezone=True), nullable=True)
    department_approved_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    department_review_note = Column(Text, nullable=True)
    citizen_confirmed_at = Column(DateTime(timezone=True), nullable=True)
    citizen_confirmed_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())


class ResolutionPhoto(Base):
    __tablename__ = "resolution_photos"
    __table_args__ = (
        CheckConstraint(
            "photo_type IN ('before', 'after')",
            name="ck_resolution_photos_type",
        ),
        UniqueConstraint("resolution_id", "photo_type", name="uq_resolution_photo_type"),
    )

    id = Column(Integer, primary_key=True)
    resolution_id = Column(Integer, ForeignKey("resolutions.id", ondelete="CASCADE"), nullable=False, index=True)
    photo_type = Column(String(10), nullable=False)
    file_name = Column(String(255), nullable=False)
    content_type = Column(String(100), nullable=False)
    file_size = Column(Integer, nullable=False)
    file_data = Column(LargeBinary, nullable=False)
    uploaded_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    uploaded_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True)
    task_id = Column(
        Integer,
        ForeignKey("grievance_tasks.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    grievance_id = Column(Integer, ForeignKey("grievances.id", ondelete="SET NULL"), nullable=True, index=True)
    type = Column(String(30), nullable=False, default="status", server_default="status")
    title = Column(String(160), nullable=False)
    message = Column(String(1000), nullable=False)
    is_read = Column(Boolean, nullable=False, default=False, server_default="false")
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())


class GrievanceSupporter(Base):
    __tablename__ = "grievance_supporters"
    __table_args__ = (
        UniqueConstraint("grievance_id", "citizen_id", name="uq_grievance_supporter"),
    )

    id = Column(Integer, primary_key=True)
    grievance_id = Column(Integer, ForeignKey("grievances.id", ondelete="CASCADE"), nullable=False, index=True)
    citizen_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())


class AutomationOutbox(Base):
    """Encrypted, durable events waiting to be delivered to n8n."""

    __tablename__ = "automation_outbox"

    event_id = Column(String(36), primary_key=True)
    event_type = Column(String(100), nullable=False, index=True)
    payload_encrypted = Column(Text, nullable=False)
    status = Column(String(20), nullable=False, default="pending", server_default="pending", index=True)
    attempt_count = Column(Integer, nullable=False, default=0, server_default="0")
    last_error = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    delivered_at = Column(DateTime(timezone=True), nullable=True)
    dispatched_at = Column(DateTime(timezone=True), nullable=True)
    next_attempt_at = Column(DateTime(timezone=True), nullable=True)
    delivery_attempt_id = Column(String(36), nullable=True)


class CommunityPost(Base):
    """A verified public update created only after department approval."""
    __tablename__ = "community_posts"

    id = Column(Integer, primary_key=True)
    resolution_id = Column(Integer, ForeignKey("resolutions.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    grievance_id = Column(Integer, ForeignKey("grievances.id", ondelete="CASCADE"), nullable=False, index=True)
    published_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    message = Column(Text, nullable=False)
    is_hidden = Column(Boolean, nullable=False, default=False, server_default="false")
    published_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())


class CommunityFeedback(Base):
    """One current helpful/not-satisfactory vote per citizen and post."""
    __tablename__ = "community_feedback"
    __table_args__ = (
        UniqueConstraint("post_id", "citizen_id", name="uq_community_feedback_post_citizen"),
        CheckConstraint("vote IN ('helpful', 'not_satisfactory')", name="ck_community_feedback_vote"),
    )

    id = Column(Integer, primary_key=True)
    post_id = Column(Integer, ForeignKey("community_posts.id", ondelete="CASCADE"), nullable=False, index=True)
    citizen_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    vote = Column(String(30), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())
