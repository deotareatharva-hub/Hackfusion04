"""Role-scoped predictive insights and a secret-protected scheduler endpoint."""
import hmac
import os

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models.role_profiles import DepartmentAdmin, Officer, SystemAdmin
from app.models.user import User
from app.services.predictive_intelligence import (
    get_officer_performance_dashboard,
    get_predictive_dashboard,
    run_predictive_analysis,
)

router = APIRouter(tags=["Predictive intelligence"])


@router.get("/api/predictive/department")
def department_predictive_dashboard(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.role != "department_admin":
        raise HTTPException(status_code=403, detail="Department admin access is required.")
    profile = db.query(DepartmentAdmin).filter(DepartmentAdmin.user_id == current_user.id).first()
    if not profile:
        raise HTTPException(status_code=403, detail="Department admin profile is missing.")
    return get_predictive_dashboard(db, department_id=profile.department_id)


@router.get("/api/predictive/admin")
def system_predictive_dashboard(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.role != "system_admin":
        raise HTTPException(status_code=403, detail="System admin access is required.")
    profile = db.query(SystemAdmin).filter(SystemAdmin.user_id == current_user.id).first()
    if not profile:
        raise HTTPException(status_code=403, detail="System admin profile is missing.")
    return get_predictive_dashboard(db)


@router.get("/api/predictive/officer")
def officer_performance_dashboard(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "officer":
        raise HTTPException(status_code=403, detail="Officer access is required.")
    profile = db.query(Officer).filter(Officer.user_id == current_user.id).first()
    if not profile:
        raise HTTPException(status_code=403, detail="Officer profile is missing.")
    return get_officer_performance_dashboard(
        db,
        department_id=profile.department_id,
        officer_id=current_user.id,
    )


@router.post("/api/internal/predictive/run")
def run_predictive_job(
    db: Session = Depends(get_db),
    job_key: str | None = Header(default=None, alias="X-Predictive-Job-Key"),
):
    expected_key = os.getenv("PREDICTIVE_JOB_SECRET", "").strip()
    if not expected_key:
        raise HTTPException(status_code=503, detail="Predictive scheduler is not configured on this backend.")
    if not job_key or not hmac.compare_digest(job_key, expected_key):
        raise HTTPException(status_code=401, detail="Invalid scheduler credential.")
    try:
        return run_predictive_analysis(db)
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Predictive analysis failed.")
