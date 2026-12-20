from sqlalchemy import (
    Boolean, CheckConstraint, Column, DateTime, ForeignKey, Integer,
    LargeBinary, String, Text, UniqueConstraint,
)
from sqlalchemy.sql import func

from app.database import Base


class Resolution(Base):
    __tablename__ = "resolutions"
    __table_args__ = (
        CheckConstraint(
            "status IN ('assigned', 'in_progress', 'awaiting_citizen', 'resolved')",
            name="ck_resolutions_status",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    grievance_id = Column(
        Integer, ForeignKey("grievances.id", ondelete="CASCADE"),
        nullable=False, unique=True,
    )
    assigned_officer_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    assigned_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    status = Column(String(30), nullable=False, default="assigned", server_default="assigned")
    resolution_message = Column(Text, nullable=True)
    citizen_feedback = Column(Text, nullable=True)
    start_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    completed_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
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

    id = Column(Integer, primary_key=True, index=True)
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

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    grievance_id = Column(Integer, ForeignKey("grievances.id", ondelete="SET NULL"), nullable=True, index=True)
    type = Column(String(30), nullable=False, default="status", server_default="status")
    title = Column(String(160), nullable=False)
    message = Column(String(1000), nullable=False)
    is_read = Column(Boolean, nullable=False, default=False, server_default="false")
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
