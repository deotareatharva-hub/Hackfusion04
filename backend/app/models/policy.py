from sqlalchemy import Column, DateTime, ForeignKey, Index, Integer, JSON, String, Text, UniqueConstraint, text
from sqlalchemy.sql import func

from app.database import Base


class PolicyUpdate(Base):
    """One attempted live policy/schema update. Only 'applied' rows change behaviour."""
    __tablename__ = "policy_updates"
    __table_args__ = (
        # A version can be applied only once, even under concurrent requests.
        Index(
            "uq_policy_updates_applied_version", "version", unique=True,
            postgresql_where=text("status = 'applied'"),
            sqlite_where=text("status = 'applied'"),
        ),
    )

    id = Column(Integer, primary_key=True)
    version = Column(Integer, nullable=False)
    status = Column(String(20), nullable=False)
    checksum = Column(String(64), nullable=False)
    payload = Column(JSON, nullable=False)
    error = Column(Text, nullable=True)
    applied_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())


class GrievanceWorkOrder(Base):
    """The single work order for a case. Updates revise it; they never add another."""
    __tablename__ = "grievance_work_orders"
    __table_args__ = (UniqueConstraint("grievance_id", name="uq_work_order_grievance"),)

    id = Column(Integer, primary_key=True)
    grievance_id = Column(Integer, ForeignKey("grievances.id", ondelete="CASCADE"), nullable=False)
    department_id = Column(Integer, ForeignKey("departments.id"), nullable=True)
    due_at = Column(DateTime(timezone=True), nullable=True)
    policy_version = Column(Integer, nullable=False)
    updated_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())


class GrievancePolicyAnswer(Base):
    """Citizen answers to questions added by schema updates."""
    __tablename__ = "grievance_policy_answers"
    __table_args__ = (UniqueConstraint("grievance_id", "field_key", name="uq_policy_answer_field"),)

    id = Column(Integer, primary_key=True)
    grievance_id = Column(Integer, ForeignKey("grievances.id", ondelete="CASCADE"), nullable=False, index=True)
    field_key = Column(String(50), nullable=False)
    value = Column(String(500), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
