"""Citizen-facing grievance email events for the n8n automation hub.

These helpers only enqueue encrypted events. They never send email inline and
never allow notification failures to roll back a grievance operation.
"""

import logging
import os
from datetime import datetime, timezone

from app.models.user import User
from app.services.automation_outbox import queue_automation_event

logger = logging.getLogger(__name__)

STATUS_LABELS = {
    "submitted": "Submitted",
    "pending_review": "Awaiting System Admin review",
    "assigned": "Officer assigned",
    "in_progress": "Work in progress",
    "awaiting_department": "Awaiting department review",
    "awaiting_citizen": "Awaiting your confirmation",
    "resolved": "Resolved",
    "rejected": "Not approved",
}


def _frontend_base_url() -> str:
    origins = [
        item.strip().rstrip("/")
        for item in os.getenv("FRONTEND_ORIGINS", "").split(",")
        if item.strip()
    ]
    return origins[0] if origins else ""


def _reference(grievance) -> str:
    return f"GRV-{grievance.id:06d}"


def _is_private(grievance) -> bool:
    return bool(
        getattr(grievance, "is_sensitive", False)
        or getattr(grievance, "identity_hiding", False)
    )


def build_grievance_submission_event(grievance, citizen, category=None):
    """Build a privacy-conscious event for a newly submitted grievance."""
    private = _is_private(grievance)
    requires_review = bool(getattr(grievance, "requires_human_review", False))
    status = grievance.status or "submitted"
    base_url = _frontend_base_url()

    event_type = (
        "grievance.human_review_required"
        if requires_review
        else "grievance.created"
    )
    data = {
        "recipient": {
            "name": citizen.full_name,
            "email": citizen.email,
        },
        "grievance": {
            "id": grievance.id,
            "reference": _reference(grievance),
            "title": "Confidential grievance" if private else grievance.title,
            "category_name": (
                None
                if private or requires_review or category is None
                else " / ".join(
                    part for part in (
                        getattr(category, "category", None),
                        getattr(category, "subcategory", None),
                    )
                    if part
                )
            ),
            "department_name": (
                None
                if private or requires_review or category is None
                else getattr(category, "responsible_department", None)
            ),
            "priority": grievance.priority,
            "status": status,
            "status_label": STATUS_LABELS.get(status, status.replace("_", " ").title()),
            "submitted_at": (
                grievance.created_at.isoformat()
                if getattr(grievance, "created_at", None)
                else None
            ),
            "sla_days": (
                None if requires_review else getattr(grievance, "sla_days_snapshot", None)
            ),
            "sla_due_at": (
                None
                if requires_review or getattr(grievance, "sla_due_at", None) is None
                else grievance.sla_due_at.isoformat()
            ),
            "requires_human_review": requires_review,
            "sensitive": private,
        },
        "tracking_url": (
            f"{base_url}/citizen/grievances/{grievance.id}" if base_url else None
        ),
        "dashboard_url": f"{base_url}/citizen" if base_url else None,
    }
    return event_type, data


def build_grievance_status_event(grievance, citizen, previous_status: str, new_status: str):
    """Build a citizen email event for one real grievance status transition."""
    private = _is_private(grievance)
    base_url = _frontend_base_url()
    data = {
        "recipient": {
            "name": citizen.full_name,
            "email": citizen.email,
        },
        "grievance": {
            "id": grievance.id,
            "reference": _reference(grievance),
            "title": "Confidential grievance" if private else grievance.title,
            "sensitive": private,
        },
        "status_update": {
            "previous_status": previous_status,
            "previous_status_label": STATUS_LABELS.get(
                previous_status, previous_status.replace("_", " ").title()
            ),
            "current_status": new_status,
            "current_status_label": STATUS_LABELS.get(
                new_status, new_status.replace("_", " ").title()
            ),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        },
        "tracking_url": (
            f"{base_url}/citizen/grievances/{grievance.id}" if base_url else None
        ),
        "dashboard_url": f"{base_url}/citizen" if base_url else None,
    }
    return "grievance.status_changed", data


def _queue_safely(db, event_type: str, data: dict, grievance_id: int):
    """Keep email queue failures inside a savepoint, preserving the main action."""
    try:
        with db.begin_nested():
            event = queue_automation_event(db, event_type=event_type, data=data)
        return event
    except Exception:
        logger.exception(
            "Could not queue citizen email event %s for grievance %s; "
            "the grievance operation will continue.",
            event_type,
            grievance_id,
        )
        return None


def queue_grievance_submission_email_event(db, grievance, citizen, category=None):
    try:
        if not getattr(citizen, "email", None):
            logger.warning(
                "Skipping citizen submission email for grievance %s: citizen email is unavailable.",
                grievance.id,
            )
            return None

        event_type, data = build_grievance_submission_event(grievance, citizen, category)
        return _queue_safely(db, event_type, data, grievance.id)
    except Exception:
        logger.exception(
            "Could not prepare citizen submission email for grievance %s; "
            "the grievance submission will continue.",
            getattr(grievance, "id", "unknown"),
        )
        return None


def queue_grievance_status_email_event(db, grievance, previous_status: str, new_status: str):
    try:
        if not previous_status or previous_status == new_status:
            return None

        citizen = db.query(User).filter(
            User.id == grievance.citizen_id,
            User.role == "citizen",
        ).first()
        if not citizen or not citizen.email:
            logger.warning(
                "Skipping citizen email event for grievance %s: citizen email is unavailable.",
                grievance.id,
            )
            return None

        event_type, data = build_grievance_status_event(
            grievance, citizen, previous_status, new_status
        )
        return _queue_safely(db, event_type, data, grievance.id)
    except Exception:
        logger.exception(
            "Could not prepare citizen status email for grievance %s; "
            "the status update will continue.",
            getattr(grievance, "id", "unknown"),
        )
        return None
