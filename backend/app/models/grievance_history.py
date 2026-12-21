
from sqlalchemy import Column, Integer, String, Text, Boolean, Date
from pgvector.sqlalchemy import Vector

from app.database import Base


class GrievanceHistory(Base):
    __tablename__ = "grievance_history"

    id = Column(Integer, primary_key=True, index=True)

    grievance_code = Column(String(30), unique=True, nullable=False)
    complaint_text = Column(Text, nullable=False)

    category_code = Column(String(20), nullable=True)
    category = Column(String(150), nullable=True)
    subcategory = Column(String(200), nullable=True)

    department_code = Column(String(20), nullable=True)

    broad_location_taluka = Column(String(100), nullable=True)
    broad_location_locality = Column(String(100), nullable=True)

    submission_date = Column(Date, nullable=True)
    resolution_date = Column(Date, nullable=True)

    status = Column(String(30), nullable=True)
    resolution_text = Column(Text, nullable=True)
    citizen_feedback = Column(String(150), nullable=True)

    priority = Column(String(20), nullable=True)
    sla_days = Column(Integer, nullable=True)

    sensitive = Column(Boolean, default=False)
    identity_hiding = Column(Boolean, default=False)

    resolution_actor = Column(String(100), nullable=True)
    ai_auto_closed = Column(Boolean, default=False)
    data_origin = Column(String(50), nullable=True)

    # Dense semantic vector generated from complaint + official classification.
    embedding = Column(Vector(768), nullable=True)
    embedding_model = Column(String(100), nullable=True)
