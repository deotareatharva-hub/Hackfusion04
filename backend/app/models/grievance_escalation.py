from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.sql import func

from app.database import Base


class GrievanceEscalation(Base):
    __tablename__ = "grievance_escalations"
    __table_args__ = (
        UniqueConstraint("trigger_key", name="uq_grievance_escalation_trigger_key"),
    )

    id = Column(Integer, primary_key=True)
    grievance_id = Column(Integer, ForeignKey("grievances.id", ondelete="CASCADE"), nullable=False, index=True)
    trigger_key = Column(String(160), nullable=False)
    trigger_type = Column(String(30), nullable=False)
    from_level = Column(String(30), nullable=False)
    to_level = Column(String(30), nullable=False)
    previous_owner_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    new_owner_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    reason = Column(Text, nullable=False)
    previous_deadline = Column(DateTime(timezone=True), nullable=True)
    next_deadline = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
