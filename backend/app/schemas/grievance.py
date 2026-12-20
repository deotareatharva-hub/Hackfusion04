
from pydantic import BaseModel, ConfigDict
from typing import Optional
from datetime import datetime


class GrievanceCreate(BaseModel):
    title: str
    description: str
    location: Optional[str] = None


class GrievanceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    citizen_id: int
    title: str
    description: str
    category_code: Optional[str] = None
    location: Optional[str] = None

    status: str
    priority: str

    is_sensitive: bool
    requires_human_review: bool
    identity_hiding: bool

    department_id: Optional[int] = None
    assigned_officer_id: Optional[int] = None
    created_at: Optional[datetime] = None
