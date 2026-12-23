"""Incident feeds and shared incident updates with per-grievance citizen fan-out."""

import json
import math
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models.department import Department
from app.models.grievance import Grievance
from app.models.grievance_attachment import GrievanceAttachment
from app.models.grievance_category import GrievanceCategory
from app.models.incident import Incident, IncidentEvent, IncidentGrievance
from app.models.role_profiles import DepartmentAdmin, Officer
from app.models.user import User
from app.models.workflow import GrievanceSupporter
from app.services.incident_impact import calculate_incident_impact, detect_safety_signal
from app.services.incident_notifications import notify_incident_citizens

router = APIRouter(prefix="/api/incidents", tags=["Incidents"])

IncidentStatus = Literal["open", "investigating", "in_progress", "resolved", "closed"]
TERMINAL_GRIEVANCE_STATUSES = {"resolved", "closed", "awaiting_citizen"}


class IncidentUpdateRequest(BaseModel):
    title: str = Field(min_length=3, max_length=160)
    message: str = Field(min_length=5, max_length=1000)
    status: IncidentStatus | None = None


def _as_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _distance_meters(latitude_a: float, longitude_a: float, latitude_b: float, longitude_b: float) -> float:
    """Haversine distance for the display/impact calculation."""
    radius = 6_371_000
    lat_a, lat_b = math.radians(latitude_a), math.radians(latitude_b)
    delta_lat = math.radians(latitude_b - latitude_a)
    delta_lon = math.radians(longitude_b - longitude_a)
    value = (
        math.sin(delta_lat / 2) ** 2
        + math.cos(lat_a) * math.cos(lat_b) * math.sin(delta_lon / 2) ** 2
    )
    return radius * 2 * math.atan2(math.sqrt(value), math.sqrt(max(0.0, 1 - value)))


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


def _incident_scope(db: Session, current_user: User):
    query = db.query(Incident).join(
        IncidentGrievance, IncidentGrievance.incident_id == Incident.id
    ).join(
        Grievance, Grievance.id == IncidentGrievance.grievance_id
    ).filter(IncidentGrievance.link_status == "confirmed")

    if current_user.role == "system_admin":
        return query
    if current_user.role == "department_admin":
        profile = db.query(DepartmentAdmin).filter(
            DepartmentAdmin.user_id == current_user.id
        ).first()
        if not profile:
            raise HTTPException(status_code=403, detail="Department admin profile is missing.")
        return query.filter(Incident.department_id == profile.department_id)
    if current_user.role == "officer":
        profile = db.query(Officer).filter(Officer.user_id == current_user.id).first()
        if not profile:
            raise HTTPException(status_code=403, detail="Officer profile is missing.")
        return query.filter(Grievance.assigned_officer_id == current_user.id)
    raise HTTPException(status_code=403, detail="This role cannot access the incident work queue.")


@router.get("/")
def list_incidents(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return one row per shared incident, with private scope applied server-side.

    Citizen references are never merged or deleted. The feed groups their
    records for staff triage and reports unique affected people separately
    from the number of submitted grievance records.
    """
    now = datetime.now(timezone.utc)
    recent_cutoff = now - timedelta(hours=6)
    soon_cutoff = now + timedelta(hours=24)
    is_officer_view = current_user.role == "officer"

    incidents = (
        _incident_scope(db, current_user)
        .distinct()
        .order_by(Incident.last_reported_at.desc(), Incident.id.desc())
        .limit(100)
        .all()
    )

    result = []
    for incident in incidents:
        linked_rows = (
            db.query(IncidentGrievance, Grievance)
            .join(Grievance, Grievance.id == IncidentGrievance.grievance_id)
            .filter(
                IncidentGrievance.incident_id == incident.id,
                IncidentGrievance.link_status == "confirmed",
            )
            .order_by(Grievance.created_at.asc(), Grievance.id.asc())
            .all()
        )
        all_grievances = [grievance for _, grievance in linked_rows]
        if not all_grievances:
            continue

        visible_grievances = (
            [g for g in all_grievances if g.assigned_officer_id == current_user.id]
            if is_officer_view else all_grievances
        )
        if not visible_grievances:
            continue

        grievance_ids = [g.id for g in all_grievances]
        visible_ids = {g.id for g in visible_grievances}

        # Distinct owners plus supporters are counted once per shared incident.
        affected_citizens = {g.citizen_id for g in all_grievances if g.citizen_id is not None}
        supporter_rows = (
            db.query(GrievanceSupporter.citizen_id)
            .filter(GrievanceSupporter.grievance_id.in_(grievance_ids))
            .all()
        )
        affected_citizens.update(user_id for (user_id,) in supporter_rows if user_id is not None)

        category = db.query(GrievanceCategory).filter(
            GrievanceCategory.category_code == incident.category_code
        ).first()
        department = db.query(Department).filter(
            Department.id == incident.department_id
        ).first()

        created_values = [_as_utc(g.created_at) for g in all_grievances]
        created_values = [value for value in created_values if value is not None]
        reports_last_6h = sum(1 for value in created_values if value >= recent_cutoff)
        first_reported = _as_utc(incident.first_reported_at)
        oldest_open_hours = (
            max(0.0, (now - first_reported).total_seconds() / 3600)
            if first_reported else 0.0
        )

        active_grievances = [
            g for g in all_grievances
            if (g.status or "").lower() not in TERMINAL_GRIEVANCE_STATUSES
        ]
        overdue_reports = 0
        due_soon_reports = 0
        for grievance in active_grievances:
            due_at = _as_utc(grievance.sla_due_at)
            if due_at is not None:
                if due_at <= now:
                    overdue_reports += 1
                elif due_at <= soon_cutoff:
                    due_soon_reports += 1

        valid_coordinates = [
            (float(g.latitude), float(g.longitude))
            for g in all_grievances
            if g.latitude is not None and g.longitude is not None
        ]
        center = (
            (float(incident.latitude), float(incident.longitude))
            if incident.latitude is not None and incident.longitude is not None
            else (valid_coordinates[0] if valid_coordinates else None)
        )
        geographic_spread = (
            max(
                (_distance_meters(center[0], center[1], lat, lon) for lat, lon in valid_coordinates),
                default=0.0,
            )
            if center else 0.0
        )
        distinct_locations = {
            (g.location or "").strip().casefold()
            for g in all_grievances
            if (g.location or "").strip()
        }
        location_count = len(distinct_locations)

        evidence_reports = (
            db.query(GrievanceAttachment.grievance_id)
            .filter(GrievanceAttachment.grievance_id.in_(grievance_ids))
            .distinct()
            .count()
        )
        safety_signal = detect_safety_signal(
            [incident.title or "", incident.summary or ""]
            + [f"{g.title or ''} {g.description or ''}" for g in all_grievances]
        )
        priorities = [(g.priority or "").lower() for g in all_grievances]
        priority_rank = {"critical": 4, "emergency": 4, "urgent": 4, "high": 3, "medium": 2, "low": 1}
        grievance_priority = max(priorities, key=lambda p: priority_rank.get(p, 0), default="medium")
        service_priority = (
            category.default_priority if category and category.default_priority
            else grievance_priority
        )
        impact = calculate_incident_impact(
            affected_citizens=len(affected_citizens),
            reports_last_6h=reports_last_6h,
            max_geographic_spread_m=geographic_spread,
            distinct_locations=location_count,
            service_priority=service_priority,
            overdue_reports=overdue_reports,
            due_soon_reports=due_soon_reports,
            oldest_open_hours=oldest_open_hours,
            evidence_reports=evidence_reports,
            safety_signal=safety_signal,
        )

        assigned_officer_ids = sorted({
            g.assigned_officer_id for g in all_grievances if g.assigned_officer_id is not None
        })
        assigned_grievance_count = sum(
            1 for g in all_grievances if g.assigned_officer_id is not None
        )
        assigned_officers = db.query(User.id, User.full_name).filter(
            User.id.in_(assigned_officer_ids)
        ).all() if assigned_officer_ids else []
        assigned_officer_names = [
            {"user_id": user_id, "full_name": full_name}
            for user_id, full_name in assigned_officers
        ]

        visible_grievances_payload = [
            {
                "id": g.id,
                "reference": f"GRV-{g.id:06d}",
                "title": g.title,
                "status": g.status,
                "priority": g.priority,
                "location": g.location,
                "created_at": g.created_at,
                "assigned_officer_id": g.assigned_officer_id,
                "is_sensitive": bool(g.is_sensitive or g.identity_hiding),
            }
            for g in visible_grievances
        ]
        open_priority = (
            impact["priority"]
            if (incident.status or "").lower() not in {"resolved", "closed"}
            else "resolved"
        )

        result.append({
            "id": incident.id,
            "incident_code": incident.incident_code,
            "title": incident.title,
            "summary": incident.summary,
            "category_code": incident.category_code,
            "category_name": category.category if category else incident.category_code,
            "department_id": incident.department_id,
            "department_name": department.name if department else None,
            "status": incident.status,
            "location_label": incident.location_label,
            "latitude": incident.latitude,
            "longitude": incident.longitude,
            "first_reported_at": incident.first_reported_at,
            "last_reported_at": incident.last_reported_at,
            "grievance_count": len(all_grievances),
            "visible_grievance_count": len(visible_grievances),
            "affected_citizen_count": len(affected_citizens),
            "reports_last_6h": reports_last_6h,
            "geographic_spread_meters": round(geographic_spread),
            "distinct_location_count": location_count,
            "overdue_grievance_count": overdue_reports,
            "due_soon_grievance_count": due_soon_reports,
            "evidence_report_count": evidence_reports,
            "oldest_open_hours": round(oldest_open_hours, 1),
            "assignment_status": (
                "unassigned" if not assigned_officer_ids
                else "partially_assigned" if assigned_grievance_count < len(all_grievances)
                else "single_officer" if len(assigned_officer_ids) == 1
                else "multiple_officers"
            ),
            "assigned_grievance_count": assigned_grievance_count,
            "assigned_officers": assigned_officer_names,
            "impact_score": impact["score"],
            "priority": open_priority,
            "impact_reason": impact["reason"],
            "priority_reasons": impact["reasons"],
            "service_priority_baseline": service_priority,
            "impact_components": impact["components"],
            "safety_signal": impact["safety_signal"],
            "grievances": visible_grievances_payload,
        })

    priority_order = {"critical": 0, "high": 1, "medium": 2, "low": 3, "resolved": 4}
    result.sort(key=lambda item: (
        priority_order.get(item["priority"], 5),
        -item["impact_score"],
        -item["grievance_count"],
    ))
    return result


@router.post("/{incident_id}/updates", status_code=201)
def publish_incident_update(
    incident_id: int,
    data: IncidentUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Publish one shared update to every owner/supporter of linked grievances.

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
