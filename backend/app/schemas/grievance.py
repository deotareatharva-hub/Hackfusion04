
from pydantic import BaseModel, ConfigDict
from typing import Optional


class GrievanceCreate(BaseModel):
    citizen_id: int
    title: str
    description: str
    category_code: Optional[str] = None
    location: Optional[str] = None
    priority: str = "medium"


class GrievanceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    citizen_id: int
    title: str
    description: str
    category_code: Optional[str]
    location: Optional[str]
    status: str
    priority: str
    is_sensitive: bool
    requires_human_review: bool
    identity_hiding: bool
