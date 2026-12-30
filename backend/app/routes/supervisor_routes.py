import hmac
import os
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.database import get_db
from app.dependencies import get_current_user
from app.models.grievance import Grievance
from app.models.grievance_escalation import GrievanceEscalation
from app.models.role_profiles import Supervisor
from app.models.user import User
from app.models.workflow import GrievanceSupporter, Resolution, Notification
from app.services.grievance_escalation import escalate_grievance, process_due_escalations


router = APIRouter(tags=["Escalation and supervision"])


class CitizenDisputeRequest(BaseModel):
    reason: str = Field(min_length=5, max_length=2000)


@router.get("/api/supervisor/queue")
def supervisor_queue(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.role != "supervisor":
        raise HTTPException(status_code=403, detail="Supervisor access required.")
    profile = db.query(Supervisor).filter(Supervisor.user_id == current_user.id).first()
    if not profile:
        raise HTTPException(status_code=403, detail="Supervisor profile is missing.")
    latest_ids = db.query(
        GrievanceEscalation.grievance_id,
        func.max(GrievanceEscalation.id).label("latest_id"),
    ).group_by(GrievanceEscalation.grievance_id).subquery()
    rows = db.query(GrievanceEscalation, Grievance).join(
        latest_ids, GrievanceEscalation.id == latest_ids.c.latest_id
    ).join(Grievance, Grievance.id == GrievanceEscalation.grievance_id).filter(
        GrievanceEscalation.new_owner_user_id == current_user.id,
        GrievanceEscalation.to_level == "supervisor",
    ).order_by(GrievanceEscalation.created_at.desc()).all()
    latest = {}
    for event, grievance in rows:
        latest.setdefault(grievance.id, (event, grievance))
    return [{
        "id": grievance.id,
        "title": grievance.title,
        "description": grievance.description,
        "status": grievance.status,
        "department_id": grievance.department_id,
        "escalation_reason": event.reason,
        "escalated_at": event.created_at,
        "sla_due_at": event.next_deadline,
        "level": event.to_level,
    } for event, grievance in latest.values()]


@router.post("/api/workflow/grievances/{grievance_id}/dispute")
def dispute_grievance(grievance_id: int, payload: CitizenDisputeRequest, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.role != "citizen":
        raise HTTPException(status_code=403, detail="Only a citizen can dispute a resolution.")
    grievance = db.query(Grievance).filter(Grievance.id == grievance_id).with_for_update().first()
    if not grievance:
        raise HTTPException(status_code=404, detail="Grievance not found.")
    linked = grievance.citizen_id == current_user.id or db.query(GrievanceSupporter.id).filter(
        GrievanceSupporter.grievance_id == grievance_id,
        GrievanceSupporter.citizen_id == current_user.id,
    ).first() is not None
    if not linked:
        raise HTTPException(status_code=404, detail="Grievance not found.")
    resolution = db.query(Resolution).filter(Resolution.grievance_id == grievance_id).with_for_update().first()
    if not resolution or resolution.status != "awaiting_citizen":
        raise HTTPException(status_code=409, detail="A dispute can be submitted only after the department approves the resolution.")
    now = datetime.now(timezone.utc)
    resolution.citizen_rework_note = payload.reason.strip()
    resolution.citizen_rework_requested_at = now
    resolution.citizen_rework_requested_by_user_id = current_user.id
    resolution.citizen_rework_count = (resolution.citizen_rework_count or 0) + 1
    resolution.status = "assigned"
    resolution.resolution_message = None
    resolution.start_at = None
    resolution.completed_at = None
    resolution.completed_by_user_id = None
    resolution.department_approved_at = None
    resolution.department_approved_by_user_id = None
    resolution.department_review_note = None
    resolution.citizen_confirmed_at = None
    resolution.citizen_confirmed_by_user_id = None
    resolution.assigned_at = now
    grievance.status = "assigned"
    event = escalate_grievance(db, grievance, "citizen_dispute", payload.reason.strip(), now)
    db.add(Notification(user_id=resolution.assigned_officer_id, grievance_id=grievance.id, type="escalation", title=f"Grievance #{grievance.id} disputed", message=payload.reason.strip()))
    db.commit()
    return {"success": True, "grievance_id": grievance.id, "escalation_level": event.to_level if event else "human_intervention", "sla_due_at": grievance.sla_due_at}


@router.post("/api/internal/escalations/run")
def run_escalation_job(x_grievsathi_secret: str | None = Header(default=None), db: Session = Depends(get_db)):
    expected = os.getenv("N8N_WEBHOOK_SECRET", "")
    if not expected or not x_grievsathi_secret or not hmac.compare_digest(x_grievsathi_secret, expected):
        raise HTTPException(status_code=403, detail="Invalid automation secret.")
    return {"processed": process_due_escalations(db, datetime.now(timezone.utc))}
