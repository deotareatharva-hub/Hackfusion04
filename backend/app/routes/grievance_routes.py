
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel

from app.database import get_db
from app.dependencies import get_current_user
from app.models.grievance import Grievance
from app.models.user import User
from app.models.role_profiles import DepartmentAdmin, Officer
from app.models.grievance_category import GrievanceCategory
from app.schemas.grievance import (
    GrievanceCreate,
    GrievanceResponse
)
from app.ai.pipeline import grievance_pipeline


router = APIRouter(
    prefix="/api/grievances",
    tags=["Grievances"]
)


class GrievanceAnalyze(BaseModel):
    title: str
    description: str
    location: str = ""


def get_visible_grievances(db: Session, user: User):
    """
    Apply server-side grievance visibility for the four canonical roles.
    """
    query = db.query(Grievance)

    if user.role == "system_admin":
        return query

    if user.role == "department_admin":
        profile = db.query(DepartmentAdmin).filter(
            DepartmentAdmin.user_id == user.id
        ).first()
        department_id = profile.department_id if profile else user.department_id

        if not department_id:
            raise HTTPException(
                status_code=403,
                detail="No department is assigned to this department administrator.",
            )

        return query.filter(Grievance.department_id == department_id)

    if user.role == "officer":
        profile = db.query(Officer).filter(
            Officer.user_id == user.id
        ).first()
        if not profile:
            raise HTTPException(
                status_code=403,
                detail="Officer profile is missing.",
            )

        # Officers see only work orders assigned to their own account.
        return query.filter(Grievance.assigned_officer_id == user.id)

    if user.role == "citizen":
        return query.filter(Grievance.citizen_id == user.id)

    raise HTTPException(
        status_code=403,
        detail="You are not authorized to access grievances.",
    )

@router.post(
    "/",
    response_model=GrievanceResponse,
    status_code=201
)
def create_grievance(
    grievance_data: GrievanceCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    if current_user.role != "citizen":
        raise HTTPException(
            status_code=403,
            detail="Only citizens can submit grievances."
        )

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

    category = None

    if (
        result.get("category_match_status") == "matched"
        and result.get("category_code")
    ):
        category = db.query(GrievanceCategory).filter(
            GrievanceCategory.category_code == result["category_code"]
        ).first()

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

        is_sensitive = bool(
            result.get("is_sensitive", True)
        )

        identity_hiding = bool(
            result.get("identity_hiding", True)
        )

        category_code = category.category_code
        department_id = category.responsible_department_id
        priority = category.default_priority

    new_grievance = Grievance(
        citizen_id=current_user.id,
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
            detail="Failed to save grievance."
        )


@router.post("/analyze")
def analyze_grievance(
    data: GrievanceAnalyze,
    current_user: User = Depends(get_current_user)
):
    if current_user.role != "citizen":
        raise HTTPException(
            status_code=403,
            detail="Only citizens can analyze grievance submissions."
        )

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


@router.get(
    "/",
    response_model=list[GrievanceResponse]
)
def get_grievances(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    return get_visible_grievances(
        db,
        current_user
    ).order_by(
        Grievance.created_at.desc()
    ).all()


@router.get(
    "/{grievance_id}",
    response_model=GrievanceResponse
)
def get_grievance(
    grievance_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    grievance = get_visible_grievances(
        db,
        current_user
    ).filter(
        Grievance.id == grievance_id
    ).first()

    if not grievance:
        raise HTTPException(
            status_code=404,
            detail="Grievance not found."
        )

    return grievance
