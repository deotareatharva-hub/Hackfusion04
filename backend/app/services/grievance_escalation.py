from datetime import datetime, timedelta, timezone
import os

from sqlalchemy.orm import Session

from app.models.grievance import Grievance
from app.models.grievance_escalation import GrievanceEscalation
from app.models.role_profiles import DepartmentAdmin, Supervisor
from app.models.user import User
from app.models.workflow import Notification
from app.services.live_policy import load_rules
from app.services.observability import trace_operation


LEVELS = ("duty_officer", "supervisor", "senior_officer", "human_intervention")


def _notify(db: Session, user_id: int | None, grievance_id: int, title: str, message: str) -> None:
    if user_id is not None:
        db.add(Notification(user_id=user_id, grievance_id=grievance_id, type="escalation", title=title, message=message))


def _owner_for_level(db: Session, grievance: Grievance, level: str) -> int | None:
    if level == "supervisor":
        profile = db.query(Supervisor).filter(Supervisor.department_id == grievance.department_id).order_by(Supervisor.created_at.asc()).first()
        return profile.user_id if profile else None
    if level == "senior_officer":
        profile = db.query(DepartmentAdmin).filter(DepartmentAdmin.department_id == grievance.department_id).first()
        return profile.user_id if profile else None
    return None


@trace_operation(
    "grievance-escalation.advance-level",
    input_builder=lambda db, grievance, trigger_type, reason, now=None: {
        "trigger_type": trigger_type if trigger_type in {"sla_missed", "citizen_dispute"} else "unknown",
        "has_existing_deadline": bool(grievance.sla_due_at),
        "current_status": grievance.status if grievance.status in {"submitted", "assigned", "in_progress", "pending_review"} else "other",
    },
    output_builder=lambda result, db, grievance, trigger_type, reason, now=None: {
        "escalated": result is not None,
        "from_level": getattr(result, "from_level", None) if getattr(result, "from_level", None) in LEVELS else None,
        "to_level": getattr(result, "to_level", None) if getattr(result, "to_level", None) in LEVELS else None,
        "trigger_type": trigger_type if trigger_type in {"sla_missed", "citizen_dispute"} else "unknown",
        "requires_human_review": bool(grievance.requires_human_review),
    },
    metadata={"feature": "grievance_escalation"},
)
def escalate_grievance(db: Session, grievance: Grievance, trigger_type: str, reason: str, now: datetime | None = None) -> GrievanceEscalation | None:
    now = now or datetime.now(timezone.utc)
    latest = db.query(GrievanceEscalation).filter(
        GrievanceEscalation.grievance_id == grievance.id
    ).order_by(GrievanceEscalation.id.desc()).first()
    from_level = latest.to_level if latest else "duty_officer"
    if from_level == "human_intervention":
        return None
    # A repeated scheduler delivery must not advance the case again before
    # the newly assigned escalation deadline has actually elapsed.
    if (
        trigger_type == "sla_missed"
        and latest is not None
        and latest.next_deadline is not None
        and now < latest.next_deadline
    ):
        return latest
    to_level = LEVELS[LEVELS.index(from_level) + 1]
    old_deadline = grievance.sla_due_at
    # V4 policy may define separate supervisor and senior-officer timers.
    # Legacy cases and categories without a CSV override keep the environment default.
    hours = max(1, int(os.getenv("GRIEVANCE_ESCALATION_HOURS", "24")))
    rule = load_rules(db).get(str(grievance.category_code or "").upper(), {})
    configured = rule.get("escalation_hours")
    if configured and to_level in {"supervisor", "senior_officer"}:
        try:
            values = [int(value) for value in str(configured).split("|")]
            position = 0 if to_level == "supervisor" else 1
            if len(values) == 2 and all(1 <= value <= 720 for value in values):
                hours = values[position]
        except (TypeError, ValueError):
            pass
    next_deadline = None if to_level == "human_intervention" else now + timedelta(hours=hours)
    trigger_basis = old_deadline.isoformat() if old_deadline else f"dispute-{getattr(grievance, 'updated_at', now).isoformat()}"
    trigger_key = f"g{grievance.id}:{trigger_type}:{from_level}:{trigger_basis}"
    existing = db.query(GrievanceEscalation).filter(GrievanceEscalation.trigger_key == trigger_key).first()
    if existing:
        return existing

    previous_owner = latest.new_owner_user_id if latest else grievance.assigned_officer_id
    new_owner = _owner_for_level(db, grievance, to_level)
    event = GrievanceEscalation(
        grievance_id=grievance.id,
        trigger_key=trigger_key,
        trigger_type=trigger_type,
        from_level=from_level,
        to_level=to_level,
        previous_owner_user_id=previous_owner,
        new_owner_user_id=new_owner,
        reason=reason,
        previous_deadline=old_deadline,
        next_deadline=next_deadline,
    )
    db.add(event)
    grievance.sla_due_at = next_deadline
    if to_level == "human_intervention":
        grievance.requires_human_review = True
        grievance.review_stage = "queued"
        data = dict(grievance.ai_review_data or {})
        data["human_intervention_required"] = True
        data["escalation_reason"] = reason
        data["pre_escalation_status"] = grievance.status
        grievance.ai_review_data = data
        grievance.status = "pending_review"
        admins = db.query(User.id).filter(User.role == "system_admin", User.is_active.is_(True)).all()
        for (admin_id,) in admins:
            _notify(db, admin_id, grievance.id, f"Human intervention required for grievance #{grievance.id}", reason)
    elif new_owner:
        _notify(db, new_owner, grievance.id, f"Grievance #{grievance.id} escalated to you", reason)
    else:
        _notify(db, None, grievance.id, "", "")
        admins = db.query(DepartmentAdmin.user_id).filter(DepartmentAdmin.department_id == grievance.department_id).all()
        for (admin_id,) in admins:
            _notify(db, admin_id, grievance.id, f"Grievance #{grievance.id} escalated", reason)
    return event


@trace_operation(
    "grievance-escalation.process-due",
    input_builder=lambda db, now=None, limit=200: {"limit": limit},
    output_builder=lambda result, db, now=None, limit=200: {"processed_count": result if isinstance(result, int) else 0},
    metadata={"feature": "grievance_escalation", "trigger": "scheduled_sla_check"},
)
def process_due_escalations(db: Session, now: datetime | None = None, limit: int = 200) -> int:
    now = now or datetime.now(timezone.utc)
    due = db.query(Grievance).filter(
        Grievance.sla_due_at.is_not(None),
        Grievance.sla_due_at <= now,
        Grievance.assigned_officer_id.is_not(None),
        Grievance.status.notin_(("resolved", "rejected", "closed", "pending_review")),
    ).order_by(Grievance.sla_due_at.asc()).with_for_update(skip_locked=True).limit(limit).all()
    processed = 0
    for grievance in due:
        event = escalate_grievance(db, grievance, "sla_missed", f"Service deadline missed at {grievance.sla_due_at.isoformat()}.", now)
        if event:
            processed += 1
    db.commit()
    return processed
