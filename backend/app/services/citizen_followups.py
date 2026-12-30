"""Scheduled reminders and human-attention flags for unanswered citizen requests."""
import logging
import os
from datetime import datetime, timedelta, timezone

from app.models.grievance import Grievance
from app.models.role_profiles import SystemAdmin
from app.models.user import User
from app.models.workflow import Notification
from app.services.automation_outbox import queue_automation_event
from app.services.human_review_triage import score_human_review_item


logger = logging.getLogger(__name__)


def _parse_datetime(value):
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc)
    except (TypeError, ValueError):
        return None


def _bounded_hours(name, default, minimum=1, maximum=720):
    try:
        value = int(os.getenv(name, str(default)))
    except (TypeError, ValueError):
        value = default
    return max(minimum, min(maximum, value))


def _queue_email_event(db, event_type, data):
    try:
        with db.begin_nested():
            event = queue_automation_event(db, event_type, data)
            return event.event_id
    except Exception:
        logger.exception("Unable to enqueue citizen follow-up event %s.", event_type)
        return None


def _notify_system_admins(db, grievance, title, message):
    admin_ids = [row[0] for row in db.query(SystemAdmin.user_id).all()]
    for admin_id in admin_ids:
        db.add(Notification(
            user_id=admin_id,
            grievance_id=grievance.id,
            type="review",
            title=title,
            message=message[:1000],
        ))


def process_due_citizen_followups(db, now=None):
    """Process reminder thresholds idempotently without changing grievance status.

    This function never treats no response as agreement or resolution. It only
    records reminders and raises a human-attention flag for overdue/urgent cases.
    """
    now = now or datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    now = now.astimezone(timezone.utc)

    first_hours = _bounded_hours("CITIZEN_FIRST_REMINDER_HOURS", 24)
    second_hours = _bounded_hours("CITIZEN_SECOND_REMINDER_HOURS", 48, first_hours + 1, 336)
    deadline_hours = _bounded_hours("CITIZEN_RESPONSE_DEADLINE_HOURS", 72, second_hours + 1, 720)

    grievances = db.query(Grievance).filter(
        Grievance.status == "pending_review",
        Grievance.review_stage == "awaiting_citizen",
    ).with_for_update().all()

    result = {
        "checked_count": 0,
        "reminder_count": 0,
        "human_attention_count": 0,
        "urgent_attention_count": 0,
        "automation_event_ids": [],
    }

    for grievance in grievances:
        result["checked_count"] += 1
        history = list(grievance.review_history or [])
        request_index = None
        request_event = None
        for index in range(len(history) - 1, -1, -1):
            candidate = history[index]
            if isinstance(candidate, dict) and candidate.get("action") == "information_requested":
                request_index, request_event = index, candidate
                break
        if request_event is None:
            continue

        metadata = request_event.get("metadata") if isinstance(request_event.get("metadata"), dict) else {}
        if metadata.get("response"):
            continue

        requested_at = _parse_datetime(metadata.get("requested_at") or request_event.get("occurred_at"))
        if requested_at is None:
            continue
        age_hours = (now - requested_at).total_seconds() / 3600
        deadline = _parse_datetime(metadata.get("response_deadline_at")) or (
            requested_at + timedelta(hours=deadline_hours)
        )

        intervals = metadata.get("reminder_intervals_hours")
        if not isinstance(intervals, list) or not intervals:
            intervals = [first_hours, second_hours]
        normalized_intervals = []
        for item in intervals[:5]:
            try:
                value = int(item)
            except (TypeError, ValueError):
                continue
            if 1 <= value <= 336:
                normalized_intervals.append(value)
        if not normalized_intervals:
            normalized_intervals = [first_hours, second_hours]

        reminders = metadata.get("reminders_sent")
        reminders = list(reminders) if isinstance(reminders, list) else []
        sent_numbers = {
            item.get("number") for item in reminders if isinstance(item, dict)
        }

        citizen = db.query(User).filter(
            User.id == grievance.citizen_id,
            User.role == "citizen",
        ).first()
        private_case = bool(grievance.is_sensitive or grievance.identity_hiding)
        email_context = {
            "recipient": {
                "name": citizen.full_name if citizen else "Citizen",
                "email": citizen.email if citizen else None,
            },
            "grievance": {
                "id": grievance.id,
                "reference": "GRV-" + str(grievance.id).zfill(6),
                "title": "Confidential grievance" if private_case else grievance.title,
            },
            "request": {
                "note": (
                    "Please sign in to GrievSathi to view the additional information request."
                    if private_case
                    else metadata.get("request_note", "")
                ),
                "requested_at": requested_at.isoformat(),
                "response_deadline_at": deadline.isoformat(),
            },
        }

        for number, interval_hours in enumerate(normalized_intervals, start=1):
            if age_hours < interval_hours or number in sent_numbers:
                continue
            sent_at = now.isoformat()
            reminders.append({"number": number, "sent_at": sent_at})
            result["reminder_count"] += 1
            db.add(Notification(
                user_id=grievance.citizen_id,
                grievance_id=grievance.id,
                type="review",
                title="Reminder: additional information is needed",
                message=(
                    "A response is still needed for grievance #" + str(grievance.id)
                    + ". Open the grievance details page to reply to the System Admin's request."
                ),
            ))
            if citizen and citizen.email:
                event_id = _queue_email_event(db, "citizen.response_reminder", {
                    **email_context,
                    "reminder": {"number": number, "sent_at": sent_at},
                })
                if event_id:
                    result["automation_event_ids"].append(event_id)

        triage = score_human_review_item(grievance, now=now)
        urgent_case = (
            bool(metadata.get("urgent_case"))
            or str(grievance.priority or "").strip().lower() in {"urgent", "critical"}
            or triage.get("triage_band") in {"P0", "P1"}
        )
        urgent_followup_due = urgent_case and age_hours >= min(normalized_intervals)
        deadline_passed = now >= deadline
        should_flag = urgent_followup_due or deadline_passed

        if should_flag and not metadata.get("human_attention_required"):
            metadata["human_attention_required"] = True
            metadata["human_attention_flagged_at"] = now.isoformat()
            metadata["urgent_case"] = urgent_case
            metadata["silence_status"] = (
                "urgent_followup_required"
                if urgent_followup_due and not deadline_passed
                else "overdue"
            )
            result["human_attention_count"] += 1
            if urgent_case:
                result["urgent_attention_count"] += 1

            title = "Urgent silent grievance needs human attention" if urgent_case else "Citizen response deadline passed"
            message = (
                f"Grievance #{grievance.id} is still awaiting a citizen response. "
                "Silence is not confirmation of resolution. "
                + ("Urgent triage requires prompt human attention." if urgent_case else "Please decide the next appropriate review action.")
            )
            _notify_system_admins(db, grievance, title, message)
            if citizen and citizen.email:
                event_id = _queue_email_event(db, "citizen.response_overdue", {
                    **email_context,
                    "attention": {
                        "urgent": urgent_case,
                        "flagged_at": now.isoformat(),
                        "deadline_passed": deadline_passed,
                    },
                })
                if event_id:
                    result["automation_event_ids"].append(event_id)

        if reminders != metadata.get("reminders_sent", []):
            metadata["reminders_sent"] = reminders
        metadata.setdefault("response_deadline_at", deadline.isoformat())
        metadata.setdefault("silence_status", "awaiting_response")

        updated_event = dict(request_event)
        updated_event["metadata"] = metadata
        history[request_index] = updated_event
        grievance.review_history = history[-100:]

    return result
