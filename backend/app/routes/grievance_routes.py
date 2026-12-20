from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models.grievance import Grievance
from app.models.user import User
from app.models.role_profiles import DepartmentAdmin, Officer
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
        profile = db.query(DepartmentAdmin).filter(
            DepartmentAdmin.user_id == user.id
        ).first()
        if not profile:
            raise HTTPException(status_code=403, detail="Department admin profile is missing.")
        return query.filter(Grievance.department_id == profile.department_id)

    if user.role == "officer":
        profile = db.query(Officer).filter(
            Officer.user_id == user.id
        ).first()
        if not profile:
            raise HTTPException(status_code=403, detail="Officer profile is missing.")
        return query.filter(Grievance.assigned_officer_id == user.id)

    if user.role == "citizen":
        return query.filter(Grievance.citizen_id == user.id)

    raise HTTPException(status_code=403, detail="You are not authorized to access grievances.")


@router.post("/", response_model=GrievanceResponse, status_code=201)
def create_grievance(
    grievance_data: GrievanceCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Create a manually categorized grievance and route it to its department queue."""
    if current_user.role != "citizen":
        raise HTTPException(status_code=403, detail="Only citizens can submit grievances.")

    category = db.query(GrievanceCategory).filter(
        GrievanceCategory.category_code == grievance_data.category_code
    ).first()
    if not category:
        raise HTTPException(status_code=422, detail="Select a valid grievance category.")

    new_grievance = Grievance(
        citizen_id=current_user.id,
        title=grievance_data.title.strip(),
        description=grievance_data.description.strip(),
        category_code=category.category_code,
        location=grievance_data.location.strip(),
        priority=category.default_priority,
        department_id=category.responsible_department_id,
        is_sensitive=bool(category.sensitive),
        requires_human_review=bool(category.sensitive),
        identity_hiding=bool(category.identity_hiding),
        status="submitted",
    )

    try:
        db.add(new_grievance)
        db.flush()

        admins = db.query(DepartmentAdmin.user_id).filter(
            DepartmentAdmin.department_id == category.responsible_department_id
        ).all()
        for (admin_user_id,) in admins:
            db.add(Notification(
                user_id=admin_user_id,
                grievance_id=new_grievance.id,
                type="assignment",
                title="New grievance received",
                message=f"A new grievance #{new_grievance.id} was submitted to your department queue.",
            ))

        db.commit()
        db.refresh(new_grievance)
        return new_grievance
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        print("GRIEVANCE DATABASE ERROR:", repr(exc))
        raise HTTPException(status_code=500, detail="Failed to submit grievance.") from exc


@router.get("/", response_model=list[GrievanceResponse])
def get_grievances(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return get_visible_grievances(db, current_user).order_by(
        Grievance.created_at.desc()
    ).all()


@router.get("/{grievance_id}", response_model=GrievanceResponse)
def get_grievance(
    grievance_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    grievance = get_visible_grievances(db, current_user).filter(
        Grievance.id == grievance_id
    ).first()
    if not grievance:
        raise HTTPException(status_code=404, detail="Grievance not found.")
    return grievance
