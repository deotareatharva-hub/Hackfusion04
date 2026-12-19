
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.grievance import Grievance
from app.models.user import User
from app.models.grievance_category import GrievanceCategory
from app.schemas.grievance import (
    GrievanceCreate,
    GrievanceResponse
)
from pydantic import BaseModel
from app.ai.pipeline import grievance_pipeline
class GrievanceAnalyze(BaseModel):
    title: str
    description: str
    location: str = ""

router = APIRouter(
    prefix="/api/grievances",
    tags=["Grievances"]
)


@router.post("/", response_model=GrievanceResponse, status_code=201)

@router.post("/", response_model=GrievanceResponse, status_code=201)
def create_grievance(
    grievance_data: GrievanceCreate,
    db: Session = Depends(get_db)
):
    # 1. Validate citizen
    citizen = db.query(User).filter(
        User.id == grievance_data.citizen_id
    ).first()

    if not citizen:
        raise HTTPException(status_code=404, detail="Citizen not found")

    if citizen.role != "citizen":
        raise HTTPException(
            status_code=400,
            detail="Only citizens can submit grievances"
        )

    # 2. Run AI pipeline independently on the backend
    state = {
        "title": grievance_data.title,
        "description": grievance_data.description,
        "location": grievance_data.location or ""
    }

    try:
        result = grievance_pipeline(state)
    except Exception as e:
        print("AI PIPELINE ERROR:", repr(e))
        result = {
            "category_match_status": "error",
            "requires_human_review": True,
            "is_sensitive": True,
            "identity_hiding": True,
            "errors": [str(e)]
        }

    # 3. Accept only a verified official category
    category = None

    if (
        result.get("category_match_status") == "matched"
        and result.get("category_code")
    ):
        category = db.query(GrievanceCategory).filter(
            GrievanceCategory.category_code == result["category_code"]
        ).first()

    # 4. Apply fail-safe rules when category is unverified
    if not category:
        requires_human_review = True
        is_sensitive = True
        identity_hiding = True
        department_id = None
        category_code = None
        priority = "high"
    else:
        requires_human_review = bool(
            result.get("requires_human_review", True)
        )
        is_sensitive = bool(result.get("is_sensitive", True))
        identity_hiding = bool(result.get("identity_hiding", True))

        category_code = category.category_code
        department_id = category.responsible_department_id
        priority = category.default_priority

    # 5. Save grievance with backend-verified AI results
    new_grievance = Grievance(
        citizen_id=grievance_data.citizen_id,
        title=grievance_data.title,
        description=grievance_data.description,
        category_code=category_code,
        location=grievance_data.location,
        priority=priority,
        department_id=department_id,
        is_sensitive=is_sensitive,
        requires_human_review=requires_human_review,
        identity_hiding=identity_hiding,
        status="submitted"
    )

    try:
        db.add(new_grievance)
        db.commit()
        db.refresh(new_grievance)
        return new_grievance

    except Exception as e:
        db.rollback()
        print("GRIEVANCE DATABASE ERROR:", repr(e))
        raise HTTPException(
            status_code=500,
            detail="Failed to save grievance"
        )


@router.post("/analyze")
def analyze_grievance(data: GrievanceAnalyze):

    state = {
        "title": data.title,
        "description": data.description,
        "location": data.location
    }

    result = grievance_pipeline(state)

    return {
        "ai_category": result.get("ai_category"),
        "confidence": result.get("confidence"),
        "category_code": result.get("category_code"),
        "category_match_status": result.get("category_match_status"),
        "category_match_details": result.get("category_match_details"),
        "is_sensitive": result.get("is_sensitive", False),
        "identity_hiding": result.get("identity_hiding", False),
        "requires_human_review": result.get("requires_human_review", True),
        "human_review_reason": result.get("human_review_reason"),
        "sla_days": result.get("sla_days"),
        "errors": result.get("errors", [])
    }
@router.get("/", response_model=list[GrievanceResponse])
def get_grievances(db: Session = Depends(get_db)):
    return db.query(Grievance).order_by(
        Grievance.created_at.desc()
    ).all()


@router.get("/{grievance_id}", response_model=GrievanceResponse)
def get_grievance(
    grievance_id: int,
    db: Session = Depends(get_db)
):
    grievance = db.query(Grievance).filter(
        Grievance.id == grievance_id
    ).first()

    if not grievance:
        raise HTTPException(
            status_code=404,
            detail="Grievance not found"
        )

    return grievance
