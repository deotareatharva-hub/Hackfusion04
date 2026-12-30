"""Incident feeds and shared incident updates with per-grievance citizen fan-out."""

import hashlib
import json
import math
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.security.untrusted_input import staff_view
from app.database import get_db
from app.dependencies import get_current_user
from app.models.department import Department
from app.models.grievance import Grievance
from app.models.grievance_attachment import GrievanceAttachment
from app.models.grievance_category import GrievanceCategory
from app.models.incident import Incident, IncidentEvent, IncidentGrievance
from app.models.role_profiles import DepartmentAdmin, Officer
from app.models.user import User
from app.models.user_security import StaffInvitation
from app.models.workflow import GrievanceSupporter, Notification, Resolution, ResolutionPhoto
from app.services.automation_outbox import dispatch_automation_event, queue_automation_event
from app.services.grievance_email_events import queue_grievance_status_email_event
from app.services.incident_impact import calculate_incident_impact, detect_safety_signal
from app.services.incident_notifications import notify_incident_citizens
from app.services.staff_invitations import build_staff_invitation_url

router = APIRouter(prefix="/api/incidents", tags=["Incidents"])

IncidentStatus = Literal["open", "investigating", "in_progress", "resolved", "closed"]
TERMINAL_GRIEVANCE_STATUSES = {"resolved", "closed", "awaiting_citizen"}


class IncidentUpdateRequest(BaseModel):
    title: str = Field(min_length=3, max_length=160)
    message: str = Field(min_length=5, max_length=1000)
    status: IncidentStatus | None = None


class IncidentAssignRequest(BaseModel):
    officer_id: int


class IncidentCompleteRequest(BaseModel):
    resolution_message: str = Field(min_length=10, max_length=5000)


class IncidentApprovalRequest(BaseModel):
    review_note: str | None = Field(default=None, max_length=2000)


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


@router.get("/map")
def list_grievance_map_markers(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return GPS grievance markers only to the responsible department or assigned officer."""
    if current_user.role == "department_admin":
        profile = db.query(DepartmentAdmin).filter(
            DepartmentAdmin.user_id == current_user.id
        ).first()
        if not profile:
            raise HTTPException(status_code=403, detail="Department admin profile is missing.")
        query = db.query(Grievance).filter(Grievance.department_id == profile.department_id)
    elif current_user.role == "officer":
        profile = db.query(Officer).filter(Officer.user_id == current_user.id).first()
        if not profile:
            raise HTTPException(status_code=403, detail="Officer profile is missing.")
        query = db.query(Grievance).filter(Grievance.assigned_officer_id == current_user.id)
    else:
        raise HTTPException(status_code=403, detail="This role cannot access the grievance map.")

    now = datetime.now(timezone.utc)
    rows = query.filter(
        Grievance.latitude.isnot(None),
        Grievance.longitude.isnot(None),
    ).order_by(Grievance.created_at.desc()).limit(1000).all()

    markers = []
    for grievance in rows:
        # Do not expose precise locations for sensitive or identity-hidden reports.
        if grievance.is_sensitive or grievance.identity_hiding:
            continue

        status = (grievance.status or "submitted").lower()
        if status in {"resolved", "closed"}:
            resolved_at = _as_utc(grievance.updated_at)
            if resolved_at is None or (now - resolved_at).total_seconds() > 60:
                continue
            marker_status = "resolved"
        elif status in {"assigned", "in_progress", "awaiting_department", "awaiting_citizen"}:
            marker_status = "in_progress"
        else:
            marker_status = "pending"

        markers.append({
            "id": grievance.id,
            "reference": f"GRV-{grievance.id:06d}",
            "title": grievance.title,
            "status": status,
            "marker_status": marker_status,
            "latitude": float(grievance.latitude),
            "longitude": float(grievance.longitude),
            "location": grievance.location,
            "created_at": grievance.created_at,
            "updated_at": grievance.updated_at,
            "assigned_officer_id": grievance.assigned_officer_id,
        })

    return {"markers": markers, "green_marker_retention_seconds": 60}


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
                "title": staff_view(g, g.title),
                "status": g.status,
                "priority": g.priority,
                "location": staff_view(g, g.location),
                "created_at": g.created_at,
                "assigned_officer_id": g.assigned_officer_id,
                "is_sensitive": bool(g.is_sensitive or g.identity_hiding),
            }
            for g in visible_grievances
        ]
        resolution_rows = db.query(Resolution).filter(
            Resolution.grievance_id.in_(grievance_ids)
        ).all()
        resolution_by_grievance = {row.grievance_id: row for row in resolution_rows}
        resolution_statuses = [
            resolution_by_grievance[g.id].status
            if g.id in resolution_by_grievance else "not_assigned"
            for g in all_grievances
        ]
        if resolution_statuses and all(status == "awaiting_department" for status in resolution_statuses):
            resolution_stage = "awaiting_department"
        elif resolution_statuses and all(status == "awaiting_citizen" for status in resolution_statuses):
            resolution_stage = "awaiting_citizen"
        elif resolution_statuses and all(status == "resolved" for status in resolution_statuses):
            resolution_stage = "resolved"
        elif any(status == "in_progress" for status in resolution_statuses):
            resolution_stage = "in_progress"
        elif any(status == "awaiting_department" for status in resolution_statuses):
            resolution_stage = "mixed_department_review"
        elif any(status == "awaiting_citizen" for status in resolution_statuses):
            resolution_stage = "citizen_feedback"
        elif len(set(resolution_statuses)) > 1:
            resolution_stage = "mixed"
        else:
            resolution_stage = "not_started"

        # Shared Incidents is the active coordination queue. Once the officer
        # submits completion, the individual grievances move to Resolution
        # Approvals (and later citizen confirmation); do not keep the same work
        # visible as an active incident at the same time.
        if resolution_stage in {
            "awaiting_department",
            "mixed_department_review",
            "awaiting_citizen",
            "citizen_feedback",
            "resolved",
        }:
            continue

        can_assign = (
            (incident.status or "").lower() not in {"resolved", "closed"}
            and all(not g.requires_human_review and (g.status or "").lower() in {"submitted", "assigned"} for g in all_grievances)
            and all(
                resolution_by_grievance[g.id].status == "assigned"
                for g in all_grievances
                if g.id in resolution_by_grievance
            )
        )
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
            "can_assign": can_assign,
            "resolution_stage": resolution_stage,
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



@router.post("/{incident_id}/assign")
def assign_incident(
    incident_id: int,
    data: IncidentAssignRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Assign one shared incident to one officer, retaining child case workflows.

    Existing Resolution rows stay one-per-grievance so citizens can continue
    tracking, reviewing, and confirming their own reference independently.
    The officer receives one incident assignment notification and one
    assignment email event for the shared task.
    """
    if current_user.role != "department_admin":
        raise HTTPException(status_code=403, detail="Only department admins can assign shared incidents.")

    profile = db.query(DepartmentAdmin).filter(
        DepartmentAdmin.user_id == current_user.id
    ).first()
    if not profile:
        raise HTTPException(status_code=403, detail="Department admin profile is missing.")

    incident = _get_incident(db, incident_id)
    if incident.department_id != profile.department_id:
        raise HTTPException(status_code=404, detail="Incident not found in your department.")

    linked_rows = (
        db.query(IncidentGrievance, Grievance)
        .join(Grievance, Grievance.id == IncidentGrievance.grievance_id)
        .filter(
            IncidentGrievance.incident_id == incident.id,
            IncidentGrievance.link_status == "confirmed",
        )
        .with_for_update()
        .all()
    )
    grievances = [grievance for _, grievance in linked_rows]
    if not grievances:
        raise HTTPException(status_code=409, detail="This incident has no confirmed grievance reports.")

    if incident.status in {"resolved", "closed"}:
        raise HTTPException(status_code=409, detail="A resolved or closed incident cannot be assigned.")

    blocked = [
        grievance.id for grievance in grievances
        if grievance.requires_human_review or grievance.status == "pending_review"
    ]
    if blocked:
        raise HTTPException(
            status_code=409,
            detail="This incident contains reports requiring System Admin review. Review those cases before assignment.",
        )

    invalid_statuses = [
        grievance.id for grievance in grievances
        if (grievance.status or "").lower() not in {"submitted", "assigned"}
    ]
    if invalid_statuses:
        raise HTTPException(
            status_code=409,
            detail="Work has already started on one or more linked reports. This incident cannot be reassigned as a group.",
        )

    resolutions = db.query(Resolution).filter(
        Resolution.grievance_id.in_([g.id for g in grievances])
    ).all()
    resolution_by_grievance = {row.grievance_id: row for row in resolutions}
    advanced_resolutions = [
        row.grievance_id for row in resolutions if row.status != "assigned"
    ]
    if advanced_resolutions:
        raise HTTPException(
            status_code=409,
            detail="One or more linked reports have progressed beyond assignment and cannot be reassigned as a group.",
        )

    officer = db.query(Officer).filter(
        Officer.user_id == data.officer_id,
        Officer.department_id == profile.department_id,
        Officer.availability_status == "available",
    ).first()
    officer_user = db.query(User).filter(
        User.id == data.officer_id,
        User.role == "officer",
    ).first()
    if not officer or not officer_user:
        raise HTTPException(status_code=409, detail="This officer is not available in your department.")

    is_pending_activation = not officer_user.is_active and officer.activation_pending
    if not officer_user.is_active and not is_pending_activation:
        raise HTTPException(status_code=409, detail="This officer account is inactive and cannot be assigned.")
    if officer_user.is_active and officer.availability_status != "available":
        raise HTTPException(status_code=409, detail="This officer is not currently available for assignment.")

    if all(
        grievance.status == "assigned"
        and grievance.assigned_officer_id == officer.user_id
        and grievance.id in resolution_by_grievance
        and resolution_by_grievance[grievance.id].assigned_officer_id == officer.user_id
        for grievance in grievances
    ):
        return {
            "success": True,
            "already_assigned": True,
            "incident_id": incident.id,
            "incident_code": incident.incident_code,
            "officer_id": officer_user.id,
            "officer_name": officer_user.full_name,
            "assigned_grievance_count": len(grievances),
            "activation_required": is_pending_activation,
            "notification_status": "already_assigned",
        }

    now = datetime.now(timezone.utc)
    previous_officer_ids = {
        grievance.assigned_officer_id
        for grievance in grievances
        if grievance.assigned_officer_id and grievance.assigned_officer_id != officer.user_id
    }
    previous_officer_ids.update(
        row.assigned_officer_id
        for row in resolutions
        if row.assigned_officer_id and row.assigned_officer_id != officer.user_id
    )
    previous_status_by_id = {grievance.id: grievance.status for grievance in grievances}

    if is_pending_activation:
        raw_token = secrets.token_urlsafe(32)
        invitation_expires_at = now + timedelta(hours=24)
        try:
            activation_url = build_staff_invitation_url(raw_token)
        except RuntimeError as exc:
            db.rollback()
            raise HTTPException(status_code=503, detail=str(exc)) from exc

        db.query(StaffInvitation).filter(
            StaffInvitation.user_id == officer_user.id,
            StaffInvitation.accepted_at.is_(None),
            StaffInvitation.revoked_at.is_(None),
        ).update({"revoked_at": now}, synchronize_session=False)
        db.add(StaffInvitation(
            user_id=officer_user.id,
            email=officer_user.email,
            full_name=officer_user.full_name,
            role="officer",
            department_id=profile.department_id,
            token_hash=hashlib.sha256(raw_token.encode("utf-8")).hexdigest(),
            expires_at=invitation_expires_at,
            created_by_user_id=current_user.id,
        ))
        officer.availability_status = "busy"
    else:
        activation_url = None
        invitation_expires_at = None

    for grievance in grievances:
        resolution = resolution_by_grievance.get(grievance.id)
        if resolution is None:
            resolution = Resolution(
                grievance_id=grievance.id,
                assigned_officer_id=officer.user_id,
                assigned_by_user_id=current_user.id,
                status="assigned",
            )
            db.add(resolution)
        else:
            resolution.assigned_officer_id = officer.user_id
            resolution.assigned_by_user_id = current_user.id
            resolution.status = "assigned"

        grievance.assigned_officer_id = officer.user_id
        grievance.status = "assigned"

    first_grievance = grievances[0]
    citizen_status_events = []
    for grievance in grievances:
        event = queue_grievance_status_email_event(
            db,
            grievance,
            previous_status_by_id[grievance.id],
            grievance.status,
        )
        if event is not None:
            citizen_status_events.append(event)

    for previous_officer_id in previous_officer_ids:
        db.add(Notification(
            user_id=previous_officer_id,
            grievance_id=first_grievance.id,
            type="status",
            title="Shared incident reassigned",
            message=f"Incident {incident.incident_code} has been reassigned to another officer.",
        ))

    db.add(Notification(
        user_id=officer_user.id,
        grievance_id=first_grievance.id,
        type="assignment",
        title="New shared incident assigned",
        message=(
            f"Incident {incident.incident_code} — {incident.title} — has been assigned to you. "
            f"It contains {len(grievances)} individually tracked citizen report(s)."
        )[:1000],
    ))

    citizen_fanout = notify_incident_citizens(
        db=db,
        incident_id=incident.id,
        notification_type="assignment",
        title="Officer assigned to shared incident",
        message=(
            f"An officer has been assigned to incident {incident.incident_code}. "
            "Your individual grievance reference and status remain available."
        ),
    )

    department = db.query(Department).filter(
        Department.id == profile.department_id
    ).first()
    frontend_origin = next(
        (
            origin.strip().rstrip("/")
            for origin in os.getenv("FRONTEND_ORIGINS", "").split(",")
            if origin.strip()
        ),
        "",
    )
    is_sensitive = any(
        grievance.is_sensitive or grievance.identity_hiding for grievance in grievances
    )
    automation_data = {
        "recipient": {"name": officer_user.full_name, "email": officer_user.email},
        "assignment": {
            "assigned_by": current_user.full_name,
            "department_name": department.name if department else "",
        },
        "grievance": {
            "id": first_grievance.id,
            "reference": f"GRV-{first_grievance.id:06d}",
            "title": "Confidential shared incident" if is_sensitive else incident.title,
            "incident_code": incident.incident_code,
            "linked_report_count": len(grievances),
            "grievance_references": (
                [] if is_sensitive else [f"GRV-{g.id:06d}" for g in grievances]
            ),
            "department_name": department.name if department else "",
            "category_code": None if is_sensitive else incident.category_code,
            "location": None if is_sensitive else incident.location_label,
            "priority": max(
                (g.priority or "medium" for g in grievances),
                key=lambda value: {"critical": 4, "high": 3, "medium": 2, "low": 1}.get(value.lower(), 0),
            ),
            "sensitive": is_sensitive,
        },
        "activation": {
            "required": is_pending_activation,
            "url": activation_url,
            "expires_at": invitation_expires_at.isoformat() if invitation_expires_at else None,
        },
        "dashboard_url": frontend_origin,
    }

    try:
        assignment_event = queue_automation_event(
            db,
            event_type="grievance.officer_assigned",
            data=automation_data,
        )
        db.commit()
    except RuntimeError as exc:
        db.rollback()
        raise HTTPException(
            status_code=503,
            detail="The assignment email cannot be queued securely. Configure AUTOMATION_EVENT_ENCRYPTION_KEY or MFA_ENCRYPTION_KEY in Render.",
        ) from exc
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Unable to save the shared incident assignment and notification event.",
        ) from exc

    background_tasks.add_task(dispatch_automation_event, assignment_event.event_id)
    for event in citizen_status_events:
        background_tasks.add_task(dispatch_automation_event, event.event_id)

    return {
        "success": True,
        "already_assigned": False,
        "incident_id": incident.id,
        "incident_code": incident.incident_code,
        "officer_id": officer_user.id,
        "officer_name": officer_user.full_name,
        "assigned_grievance_count": len(grievances),
        "affected_citizen_notification_count": citizen_fanout["notification_count"],
        "activation_required": is_pending_activation,
        "assignment_email_status": "queued",
        "individual_grievance_statuses_updated": True,
    }

def _notify_shared_grievance_citizens(
    db: Session,
    grievance: Grievance,
    notification_type: str,
    title: str,
    message: str,
) -> None:
    citizen_ids = {grievance.citizen_id} if grievance.citizen_id else set()
    supporter_rows = db.query(GrievanceSupporter.citizen_id).filter(
        GrievanceSupporter.grievance_id == grievance.id
    ).all()
    citizen_ids.update(user_id for (user_id,) in supporter_rows if user_id is not None)
    for user_id in citizen_ids:
        db.add(Notification(
            user_id=user_id,
            grievance_id=grievance.id,
            type=notification_type,
            title=title,
            message=message[:1000],
        ))


def _assigned_incident_work(
    db: Session,
    incident: Incident,
    officer: User,
) -> list[tuple[Grievance, Resolution]]:
    linked = (
        db.query(Grievance)
        .join(IncidentGrievance, IncidentGrievance.grievance_id == Grievance.id)
        .filter(
            IncidentGrievance.incident_id == incident.id,
            IncidentGrievance.link_status == "confirmed",
        )
        .order_by(Grievance.id.asc())
        .with_for_update()
        .all()
    )
    if not linked:
        raise HTTPException(status_code=409, detail="This incident has no confirmed grievance reports.")
    work = []
    for grievance in linked:
        resolution = db.query(Resolution).filter(
            Resolution.grievance_id == grievance.id
        ).with_for_update().first()
        if (
            grievance.assigned_officer_id != officer.id
            or resolution is None
            or resolution.assigned_officer_id != officer.id
        ):
            raise HTTPException(
                status_code=403,
                detail="Every linked grievance must be assigned to you before you can update this shared incident.",
            )
        work.append((grievance, resolution))
    return work


@router.post("/{incident_id}/start")
def start_shared_incident_work(
    incident_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "officer":
        raise HTTPException(status_code=403, detail="Only the assigned officer can start shared incident work.")
    incident = _get_incident(db, incident_id)
    work = _assigned_incident_work(db, incident, current_user)
    if incident.status in {"resolved", "closed"}:
        raise HTTPException(status_code=409, detail="A resolved incident cannot be started.")
    if all(resolution.status == "in_progress" for _, resolution in work):
        return {"success": True, "already_started": True, "incident_id": incident.id, "grievance_count": len(work)}
    if any(resolution.status != "assigned" for _, resolution in work):
        raise HTTPException(status_code=409, detail="All linked grievance tasks must be assigned and not yet started.")
    now = datetime.now(timezone.utc)
    email_event_ids = []
    for grievance, resolution in work:
        previous_status = grievance.status
        resolution.start_at = now
        resolution.status = "in_progress"
        grievance.status = "in_progress"
        _notify_shared_grievance_citizens(
            db, grievance, "status", "Shared incident work started",
            f"The officer has started work on shared incident {incident.incident_code}, which includes your grievance #{grievance.id}.",
        )
        event = queue_grievance_status_email_event(db, grievance, previous_status, grievance.status)
        if event is not None:
            email_event_ids.append(event.event_id)
    incident.status = "in_progress"
    db.commit()
    for event_id in email_event_ids:
        background_tasks.add_task(dispatch_automation_event, event_id)
    return {"success": True, "incident_id": incident.id, "incident_code": incident.incident_code, "grievance_count": len(work), "status": incident.status}


@router.post("/{incident_id}/photos")
def upload_shared_incident_photo(
    incident_id: int,
    photo_type: str = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "officer":
        raise HTTPException(status_code=403, detail="Only the assigned officer can upload shared incident evidence.")
    incident = _get_incident(db, incident_id)
    work = _assigned_incident_work(db, incident, current_user)
    if not all(resolution.status == "in_progress" for _, resolution in work):
        raise HTTPException(status_code=409, detail="Start the shared incident before uploading evidence.")
    photo_type = photo_type.strip().lower()
    if photo_type not in {"before", "after"}:
        raise HTTPException(status_code=422, detail="Photo type must be before or after.")
    allowed_types = {"image/jpeg", "image/png", "image/webp"}
    if file.content_type not in allowed_types:
        raise HTTPException(status_code=415, detail="Upload a JPG, PNG, or WEBP image.")
    file_data = file.file.read(5 * 1024 * 1024 + 1)
    if not file_data or len(file_data) > 5 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Each proof photo must be 5 MB or smaller.")
    valid_signature = (
        (file.content_type == "image/jpeg" and file_data.startswith(b"\xff\xd8\xff"))
        or (file.content_type == "image/png" and file_data.startswith(b"\x89PNG\r\n\x1a\n"))
        or (file.content_type == "image/webp" and len(file_data) >= 12 and file_data[:4] == b"RIFF" and file_data[8:12] == b"WEBP")
    )
    if not valid_signature:
        raise HTTPException(status_code=415, detail="The uploaded file does not contain a valid JPG, PNG, or WEBP image.")
    safe_name = os.path.basename(file.filename or f"{photo_type}.jpg")[:255]
    now = datetime.now(timezone.utc)
    for _, resolution in work:
        photo = db.query(ResolutionPhoto).filter(
            ResolutionPhoto.resolution_id == resolution.id,
            ResolutionPhoto.photo_type == photo_type,
        ).first()
        if photo is None:
            db.add(ResolutionPhoto(
                resolution_id=resolution.id,
                photo_type=photo_type,
                file_name=safe_name,
                content_type=file.content_type,
                file_size=len(file_data),
                file_data=file_data,
                uploaded_by_user_id=current_user.id,
                uploaded_at=now,
            ))
        else:
            photo.file_name = safe_name
            photo.content_type = file.content_type
            photo.file_size = len(file_data)
            photo.file_data = file_data
            photo.uploaded_by_user_id = current_user.id
            photo.uploaded_at = now
    db.commit()
    return {
        "success": True,
        "incident_id": incident.id,
        "photo_type": photo_type,
        "linked_grievance_count": len(work),
        "file_name": safe_name,
    }


@router.post("/{incident_id}/complete")
def complete_shared_incident_work(
    incident_id: int,
    data: IncidentCompleteRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "officer":
        raise HTTPException(status_code=403, detail="Only the assigned officer can submit shared incident completion.")
    incident = _get_incident(db, incident_id)
    work = _assigned_incident_work(db, incident, current_user)
    if not all(resolution.status == "in_progress" and resolution.start_at for _, resolution in work):
        raise HTTPException(status_code=409, detail="Start the shared incident before submitting completion.")
    now = datetime.now(timezone.utc)
    email_event_ids = []
    for grievance, resolution in work:
        previous_status = grievance.status
        resolution.resolution_message = data.resolution_message.strip()
        resolution.completed_at = now
        resolution.completed_by_user_id = current_user.id
        resolution.status = "awaiting_department"
        grievance.status = "awaiting_department"
        _notify_shared_grievance_citizens(
            db, grievance, "resolution", "Shared incident completion submitted",
            f"The officer submitted completion evidence for shared incident {incident.incident_code}. Your grievance #{grievance.id} is waiting for department review.",
        )
        admins = db.query(DepartmentAdmin.user_id).filter(
            DepartmentAdmin.department_id == grievance.department_id
        ).all()
        for (admin_id,) in admins:
            db.add(Notification(
                user_id=admin_id,
                grievance_id=grievance.id,
                type="resolution",
                title="Shared incident needs approval",
                message=f"Incident {incident.incident_code} completion is ready for review across grievance #{grievance.id}.",
            ))
        event = queue_grievance_status_email_event(db, grievance, previous_status, grievance.status)
        if event is not None:
            email_event_ids.append(event.event_id)
    incident.status = "in_progress"
    db.commit()
    for event_id in email_event_ids:
        background_tasks.add_task(dispatch_automation_event, event_id)
    return {"success": True, "incident_id": incident.id, "incident_code": incident.incident_code, "grievance_count": len(work), "status": "awaiting_department"}


@router.post("/{incident_id}/approve-resolution")
def approve_shared_incident_resolution(
    incident_id: int,
    data: IncidentApprovalRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "department_admin":
        raise HTTPException(status_code=403, detail="Only the Department Admin can approve shared incident completion.")
    profile = db.query(DepartmentAdmin).filter(
        DepartmentAdmin.user_id == current_user.id
    ).first()
    incident = _get_incident(db, incident_id)
    if not profile or profile.department_id != incident.department_id:
        raise HTTPException(status_code=404, detail="Incident not found in your department.")
    work = (
        db.query(Grievance, Resolution)
        .join(IncidentGrievance, IncidentGrievance.grievance_id == Grievance.id)
        .join(Resolution, Resolution.grievance_id == Grievance.id)
        .filter(
            IncidentGrievance.incident_id == incident.id,
            IncidentGrievance.link_status == "confirmed",
        )
        .with_for_update()
        .all()
    )
    if not work:
        raise HTTPException(status_code=409, detail="This incident has no assigned grievance resolutions.")
    if not all(resolution.status == "awaiting_department" for _, resolution in work):
        raise HTTPException(status_code=409, detail="Every linked report must be waiting for department approval.")
    now = datetime.now(timezone.utc)
    email_event_ids = []
    for grievance, resolution in work:
        previous_status = grievance.status
        resolution.department_approved_at = now
        resolution.department_approved_by_user_id = current_user.id
        resolution.department_review_note = data.review_note.strip() if data.review_note else None
        resolution.status = "awaiting_citizen"
        grievance.status = "awaiting_citizen"
        _notify_shared_grievance_citizens(
            db, grievance, "resolution", "Resolution ready for your feedback",
            f"The department approved the shared incident work. Please review the evidence and submit feedback for your grievance #{grievance.id}.",
        )
        event = queue_grievance_status_email_event(db, grievance, previous_status, grievance.status)
        if event is not None:
            email_event_ids.append(event.event_id)
    db.commit()
    for event_id in email_event_ids:
        background_tasks.add_task(dispatch_automation_event, event_id)
    return {"success": True, "incident_id": incident.id, "incident_code": incident.incident_code, "grievance_count": len(work), "status": "awaiting_citizen", "individual_feedback_required": True}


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
