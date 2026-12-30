from sqlalchemy import (
    Column, DateTime, ForeignKey, Integer, JSON, String, UniqueConstraint,
)
from sqlalchemy.sql import func

from app.database import Base


class GrievanceDraft(Base):
    """Citizen-owned unfinished grievance data; drafts never enter routing."""

    __tablename__ = "grievance_drafts"

    id = Column(Integer, primary_key=True)
    citizen_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    data = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now(), index=True)


class SubmissionAttempt(Base):
    """Maps one stable client key to at most one grievance for a citizen."""

    __tablename__ = "submission_attempts"
    __table_args__ = (
        UniqueConstraint("citizen_id", "idempotency_key", name="uq_submission_attempt_citizen_key"),
    )

    id = Column(Integer, primary_key=True)
    citizen_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    idempotency_key = Column(String(128), nullable=False)
    payload_hash = Column(String(64), nullable=False)
    grievance_id = Column(Integer, ForeignKey("grievances.id", ondelete="SET NULL"), nullable=True, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    completed_at = Column(DateTime(timezone=True), nullable=True)
