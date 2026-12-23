"""Administrative incident updates with per-grievance citizen notification fan-out."""

import json
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models.incident import Incident, IncidentEvent, IncidentGrievance
from app.models.role_profiles import DepartmentAdmin
from app.models.user import User
from app.services.incident_notifications import notify_incident_citizens

router = APIRouter(prefix="/api/incidents", tags=["Incidents"])

IncidentStatus = Literal["open", "investigating", "in_progress", "resolved", "closed"]


class IncidentUpdateRequest(BaseModel):
    title: str = Field(min_length=3, max_length=160)
    message: str = Field(min_length=5, max_length=1000)
    status: IncidentStatus | None = None


def _get_incident(db: Session, incident_id: int) -> Incident:
    incident = db.query(Incident).filter(Incident.id == incident_id).first()
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found.")
    return incident


def _authorize_incident_update(db: Session, user: User, incident: Incident) -> None:
    if user.role == "system_admin":
        return
    if user.role != "department_admin":
        raise HTTPException(
            status_code=403,
            detail="Only a System Admin or the responsible Department Admin can update an incident.",
        )
    profile = db.query(DepartmentAdmin).filter(
        DepartmentAdmin.user_id == user.id
    ).first()
    if not profile or profile.department_id != incident.department_id:
        raise HTTPException(status_code=404, detail="Incident not found in your department.")


@router.post("/{incident_id}/updates", status_code=201)
def publish_incident_update(
    incident_id: int,
    data: IncidentUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Publish an incident update to every owner/supporter of every linked grievance.

    The root incident status is updated independently. Individual grievance
    statuses are intentionally not overwritten: each citizen keeps their own
    reference, workflow, and resolution confirmation.
    """
    incident = _get_incident(db, incident_id)
    _authorize_incident_update(db, current_user, incident)

    linked_count = db.query(IncidentGrievance.id).filter(
        IncidentGrievance.incident_id == incident.id,
        IncidentGrievance.link_status == "confirmed",
    ).count()
    if linked_count == 0:
        raise HTTPException(status_code=409, detail="This incident has no confirmed grievance links.")

    previous_status = incident.status
    if data.status is not None:
        incident.status = data.status

    event_type = (
        "incident_status_changed"
        if data.status is not None and data.status != previous_status
        else "incident_update"
    )
    event_message = data.message.strip()
    if data.status is not None:
        event_message = f"{event_message} Incident status: {data.status.replace('_', ' ')}."

    event = IncidentEvent(
        incident_id=incident.id,
        actor_user_id=current_user.id,
        event_type=event_type,
        title=data.title.strip(),
        message=event_message,
        metadata_json=json.dumps({
            "previous_status": previous_status,
            "status": incident.status,
        }),
    )
    db.add(event)

    fanout = notify_incident_citizens(
        db=db,
        incident_id=incident.id,
        notification_type="status",
        title=data.title.strip(),
        message=(
            f"{event_message} This update applies to incident {incident.incident_code}; "
            "your individual grievance reference and status remain available."
        ),
    )

    db.commit()
    db.refresh(incident)
    return {
        "success": True,
        "incident_id": incident.id,
        "incident_code": incident.incident_code,
        "status": incident.status,
        "event_id": event.id,
        "affected_grievance_count": fanout["grievance_count"],
        "notification_count": fanout["notification_count"],
        "individual_grievance_statuses_changed": False,
    }
