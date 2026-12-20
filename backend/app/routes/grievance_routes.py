from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.ai.pipeline import grievance_pipeline
from app.database import get_db
from app.dependencies import get_current_user
from app.models.grievance import Grievance
from app.models.user import User
from app.models.role_profiles import DepartmentAdmin, Officer, SystemAdmin
from app.models.grievance_category import GrievanceCategory
from app.models.workflow import Notification
from app.schemas.grievance import GrievanceCreate, GrievanceResponse


router = APIRouter(prefix="/api/grievances", tags=["Grievances"])


def get_visible_grievances(db: Session, user: User):
    """Apply server-side grievance visibility for the four canonical roles."""
    query = db.query(Grievance)
    if user.role == "system_admin":
        return query
    if user.role == "department_admin":
        profile = db.query(DepartmentAdmin).filter(DepartmentAdmin.user_id == user.id).first()
        if not profile:
            raise HTTPException(status_code=403, detail="Department admin profile is missing.")
        return query.filter(Grievance.department_id == profile.department_id, Grievance.status != "pending_review")
    if user.role == "officer":
        profile = db.query(Officer).filter(Officer.user_id == user.id).first()
        if not profile:
            raise HTTPException(status_code=403, detail="Officer profile is missing.")
        return query.filter(Grievance.assigned_officer_id == user.id, Grievance.status != "pending_review")
    if user.role == "citizen":
        return query.filter(Grievance.citizen_id == user.id)
    raise HTTPException(status_code=403, detail="You are not authorized to access grievances.")


@router.post("/", response_model=GrievanceResponse, status_code=201)
def create_grievance(
    grievance_data: GrievanceCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Run AI intake; uncertain cases go to the System Admin review queue."""
    if current_user.role != "citizen":
        raise HTTPException(status_code=403, detail="Only citizens can submit grievances.")

    state = {
        "citizen_id": current_user.id,
        "title": grievance_data.title.strip(),
        "description": grievance_data.description.strip(),
        "location": grievance_data.location.strip(),
        "errors": [],
        "audit_actions": [],
    }
    try:
        state = grievance_pipeline(state)
    except Exception as exc:
        state.setdefault("errors", []).append(f"AI pipeline error: {exc}")
        state["requires_human_review"] = True
        state["category_match_status"] = "error"

    category = None
    category_code = state.get("category_code")
    if category_code:
        category = db.query(GrievanceCategory).filter(
            GrievanceCategory.category_code == category_code
        ).first()

    requires_review = bool(
        state.get("requires_human_review") or state.get("errors")
        or not category or state.get("category_match_status") != "matched"
    )
    if not category:
        category_code = None

    review_data = {
        "confidence": state.get("confidence"),
        "extracted_fields": state.get("extracted_fields", {}),
        "missing_fields": state.get("missing_fields", []),
        "category_match_status": state.get("category_match_status", "error"),
        "category_match_details": state.get("category_match_details", {}),
        "policy_flags": state.get("policy_flags", []),
        "human_review_reason": state.get("human_review_reason", ""),
        "auto_resolution_allowed": bool(state.get("auto_resolution_allowed", False)),
        "errors": state.get("errors", []),
        "audit_actions": state.get("audit_actions", []),
    }
    new_grievance = Grievance(
        citizen_id=current_user.id,
        title=grievance_data.title.strip(),
        description=grievance_data.description.strip(),
        category_code=category_code,
        location=grievance_data.location.strip(),
        priority=category.default_priority if category else "medium",
        department_id=category.responsible_department_id if category and not requires_review else None,
        is_sensitive=bool(state.get("is_sensitive", False)),
        requires_human_review=requires_review,
        identity_hiding=bool(state.get("identity_hiding", False)),
        ai_review_data=review_data,
        status="pending_review" if requires_review else "submitted",
    )

    try:
        db.add(new_grievance)
        db.flush()
        if requires_review:
            admins = db.query(SystemAdmin.user_id).all()
            for (admin_user_id,) in admins:
                db.add(Notification(
                    user_id=admin_user_id, grievance_id=new_grievance.id,
                    type="review", title="Grievance requires human review",
                    message=f"Grievance #{new_grievance.id} is waiting in the Human Review Centre.",
                ))
        else:
            admins = db.query(DepartmentAdmin.user_id).filter(
                DepartmentAdmin.department_id == category.responsible_department_id
            ).all()
            for (admin_user_id,) in admins:
                db.add(Notification(
                    user_id=admin_user_id, grievance_id=new_grievance.id,
                    type="assignment", title="New grievance received",
                    message=f"A new grievance #{new_grievance.id} was automatically categorized and sent to your department queue.",
                ))
        db.commit()
        db.refresh(new_grievance)
        return new_grievance
    except Exception as exc:
        db.rollback()
        print("GRIEVANCE DATABASE ERROR:", repr(exc))
        raise HTTPException(status_code=500, detail="Failed to submit grievance.") from exc


@router.get("/", response_model=list[GrievanceResponse])
def get_grievances(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return get_visible_grievances(db, current_user).order_by(Grievance.created_at.desc()).all()


@router.get("/{grievance_id}", response_model=GrievanceResponse)
def get_grievance(grievance_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    grievance = get_visible_grievances(db, current_user).filter(Grievance.id == grievance_id).first()
    if not grievance:
        raise HTTPException(status_code=404, detail="Grievance not found.")
    return grievance
