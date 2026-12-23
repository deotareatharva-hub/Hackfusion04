from sqlalchemy import Column, DateTime, Float, ForeignKey, Integer, JSON, String, UniqueConstraint
from sqlalchemy.sql import func
from app.database import Base


class SlaRiskAlert(Base):
    """Idempotent audit record for a predictive SLA or recurrence alert."""
    __tablename__ = "sla_risk_alerts"
    __table_args__ = (UniqueConstraint("dedupe_key", name="uq_sla_risk_alert_dedupe_key"),)

    id = Column(Integer, primary_key=True)
    insight_type = Column(String(30), nullable=False, index=True)
    grievance_id = Column(Integer, ForeignKey("grievances.id", ondelete="SET NULL"), nullable=True, index=True)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True, index=True)
    risk_level = Column(String(20), nullable=False)
    risk_score = Column(Float, nullable=False)
    risk_factors = Column(JSON, nullable=False)
    historical_sample_size = Column(Integer, nullable=False, default=0, server_default="0")
    historical_breach_rate = Column(Float, nullable=True)
    dedupe_key = Column(String(180), nullable=False)
    observed_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
