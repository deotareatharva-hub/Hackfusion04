
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, Boolean
from sqlalchemy.sql import func

from app.database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)

    full_name = Column(String(100), nullable=False)
    email = Column(String(150), unique=True, nullable=False, index=True)
    phone = Column(String(15), nullable=True)

    # Password can be NULL for Google OAuth users.
    hashed_password = Column(String(255), nullable=True)

    # Google account identifier.
    google_sub = Column(String(255), unique=True, nullable=True, index=True)

    # Canonical roles: citizen, department_admin, officer, system_admin.
    # Keep department_id temporarily for compatibility during the migration.
    role = Column(String(30), nullable=False, default="citizen")

    # Assigned by an administrator for department officers.
    department_id = Column(
        Integer,
        ForeignKey("departments.id"),
        nullable=True
    )

    is_active = Column(Boolean, nullable=False, default=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
