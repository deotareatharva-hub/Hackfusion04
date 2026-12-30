"""Role-scoped recurring hotspot and prevention insights."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models.role_profiles import DepartmentAdmin
from app.models.user import User
from app.services.hotspot_prevention import get_hotspot_prevention_insights

router = APIRouter(prefix="/api/prevention", tags=["Hotspot prevention"])


@router.get("/hotspots")
def list_preventive_hotspots(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role == "system_admin":
        return get_hotspot_prevention_insights(db)
    if current_user.role == "department_admin":
        profile = db.query(DepartmentAdmin).filter(
            DepartmentAdmin.user_id == current_user.id
        ).first()
        if not profile:
            raise HTTPException(status_code=403, detail="Department admin profile is missing.")
        return get_hotspot_prevention_insights(db, department_id=profile.department_id)
    raise HTTPException(status_code=403, detail="Only System Admin and Department Admin can view preventive hotspots.")
