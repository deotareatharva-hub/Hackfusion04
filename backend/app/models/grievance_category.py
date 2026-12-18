
from sqlalchemy import Column, Integer, String, Boolean, Text, ForeignKey
from app.database import Base


class GrievanceCategory(Base):
    __tablename__ = "grievance_categories"

    id = Column(Integer, primary_key=True, index=True)

    category_code = Column(String(20), unique=True, nullable=False)
    category = Column(String(150), nullable=False)
    subcategory = Column(String(200), nullable=False)

    responsible_department_id = Column(
        Integer,
        ForeignKey("departments.id"),
        nullable=False
    )

    responsible_department = Column(String(150), nullable=False)
    default_assignee = Column(String(200), nullable=True)

    sla_days = Column(Integer, nullable=False)
    sensitive = Column(Boolean, default=False)
    identity_hiding = Column(Boolean, default=False)
    default_priority = Column(String(20), nullable=False)
    auto_resolution_allowed = Column(Boolean, default=False)

    policy_note = Column(Text, nullable=True)
