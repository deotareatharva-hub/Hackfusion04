
from sqlalchemy import Column, Integer, String, Boolean, Text
from app.database import Base


class Department(Base):
    __tablename__ = "departments"

    id = Column(Integer, primary_key=True, index=True)

    department_code = Column(String(20), unique=True, nullable=False)
    name = Column(String(150), nullable=False)
    description = Column(String(500), nullable=True)

    jurisdiction_type = Column(String(50), nullable=True)
    jurisdiction_mapping = Column(Text, nullable=True)

    contact_email_demo = Column(String(150), nullable=True)
    contact_channel = Column(String(100), nullable=True)
    mock_webhook_id = Column(String(100), nullable=True)

    is_real_contact = Column(Boolean, default=False)
    notes = Column(Text, nullable=True)

    is_active = Column(Boolean, default=True)
