import hashlib
import os
import secrets
from datetime import datetime, timedelta, timezone

import httpx
from urllib.parse import urlencode, urlsplit, urlunsplit

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from app.security.untrusted_input import staff_view
from app.database import get_db
from app.dependencies import get_current_user
from app.models.department import Department
from app.models.role_profiles import (
    Citizen,
    DepartmentAdmin,
    Officer,
    Supervisor,
    SystemAdmin,
)
from app.models.user import User
from app.models.user_security import MFARecoveryCode, StaffInvitation, UserMFA
from app.models.grievance import Grievance
from app.models.grievance_category import GrievanceCategory
from app.models.task_coordination import (
    GrievanceTask,
    TaskDependency,
    TaskParentDependency,
)
from app.models.audit_log import AuditLog
from app.models.workflow import Notification
from app.services import live_policy
from app.services.task_coordination import dependency_would_create_cycle
from app.services.automation_outbox import dispatch_automation_event, queue_automation_event
from app.services.grievance_email_events import queue_grievance_status_email_event
from app.services.incident_clustering import cluster_grievance
from app.services.human_review_triage import score_human_review_item


router = APIRouter(prefix="/api/admin", tags=["System Administration"])


class CreateStaffRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    role: str
    department_id: int = Field(gt=0)


class BulkCreateStaffRequest(BaseModel):
    staff: list[CreateStaffRequest] = Field(min_length=1, max_length=100)


def require_system_admin(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    if current_user.role != "system_admin":
        raise HTTPException(
            status_code=403,
            detail="Only system administrators can manage staff accounts.",
        )

    profile = db.query(SystemAdmin).filter(
        SystemAdmin.user_id == current_user.id
    ).first()
    if not profile:
        raise HTTPException(
            status_code=403,
            detail="System administrator profile is missing.",
        )

    return current_user


def _build_invitation_url(raw_token: str) -> str:
    """Build an HTTPS frontend URL with the bearer token in its URL fragment.

    URL fragments are not sent in HTTP requests or Referer headers. The frontend
    reads the fragment and removes it from browser history before submitting it.
    """
    base_url = os.getenv("STAFF_INVITATION_BASE_URL", "").strip()
    if not base_url:
        raise RuntimeError("STAFF_INVITATION_BASE_URL is not configured.")

    parsed = urlsplit(base_url)
    if parsed.scheme != "https" or not parsed.netloc:
        raise RuntimeError(
            "STAFF_INVITATION_BASE_URL must be an absolute HTTPS frontend URL."
        )

    # Ensure any existing fragment is discarded before adding the one-time token.
    clean_base = urlunsplit(
        (parsed.scheme, parsed.netloc, parsed.path, parsed.query, "")
    )
    return f"{clean_base}#{urlencode({'token': raw_token})}"


@router.get("/users")
def list_users(
    db: Session = Depends(get_db),
    system_admin: User = Depends(require_system_admin),
):
    """Return account directory data without passwords, MFA secrets or invite tokens."""
    users = db.query(User).order_by(User.created_at.desc()).all()
    result = []

    for user in users:
        department_id = user.department_id

        if user.role == "department_admin":
            profile = db.query(DepartmentAdmin).filter(
                DepartmentAdmin.user_id == user.id
            ).first()
            department_id = profile.department_id if profile else department_id
        elif user.role == "officer":
            profile = db.query(Officer).filter(
                Officer.user_id == user.id
            ).first()
            department_id = profile.department_id if profile else department_id
        elif user.role == "supervisor":
            profile = db.query(Supervisor).filter(Supervisor.user_id == user.id).first()
            department_id = profile.department_id if profile else department_id

        department = None
        if department_id:
            department = db.query(Department).filter(
                Department.id == department_id
            ).first()

        mfa = db.query(UserMFA).filter(
            UserMFA.user_id == user.id
        ).first()

        result.append({
            "id": user.id,
            "full_name": user.full_name,
            "email": user.email,
            "role": user.role,
            "department_id": department_id,
            "department_name": department.name if department else None,
            "is_active": user.is_active,
            "mfa_enabled": bool(mfa and mfa.is_enabled),
            "created_at": user.created_at,
        })

    return result


def _create_staff_invitation(
    payload: CreateStaffRequest,
    db: Session,
    system_admin: User,
    background_tasks: BackgroundTasks | None = None,
):
    """Create a pending staff account and a one-time activation link."""
    if payload.role not in {"department_admin", "officer", "supervisor"}:
        raise HTTPException(
            status_code=400,
            detail="Only department_admin, supervisor and officer accounts can be invited here.",
        )

    department = db.query(Department).filter(
        Department.id == payload.department_id,
        Department.is_active.is_(True),
    ).first()
    if not department:
        raise HTTPException(status_code=404, detail="Active department not found.")

    email = str(payload.email).lower().strip()
    full_name = payload.full_name.strip()
    now = datetime.now(timezone.utc)

    try:
        existing_user = db.query(User).filter(
            User.email == email
        ).with_for_update().first()

        if payload.role == "officer":
            if existing_user and (
                existing_user.is_active
                or existing_user.role != "officer"
                or existing_user.hashed_password
                or existing_user.google_sub
            ):
                raise HTTPException(
                    status_code=409,
                    detail="This email already belongs to an active or previously activated account.",
                )

            if existing_user:
                officer_user = existing_user
                officer_user.full_name = full_name
                officer_user.department_id = department.id
            else:
                officer_user = User(
                    full_name=full_name,
                    email=email,
                    role="officer",
                    department_id=department.id,
                    hashed_password=None,
                    google_sub=None,
                    is_active=False,
                )
                db.add(officer_user)
                db.flush()

            officer_profile = db.query(Officer).filter(
                Officer.user_id == officer_user.id
            ).first()
            if officer_profile and (
                not officer_profile.activation_pending
                or officer_profile.department_id != department.id
                or officer_profile.availability_status != "available"
            ):
                raise HTTPException(
                    status_code=409,
                    detail="This officer is already registered or belongs to another department.",
                )
            if officer_profile is None:
                db.add(Officer(
                    user_id=officer_user.id,
                    department_id=department.id,
                    availability_status="available",
                    activation_pending=True,
                    created_by_user_id=system_admin.id,
                ))
            else:
                officer_profile.activation_pending = True
                officer_profile.availability_status = "available"
            legacy_user_id = officer_user.id
        else:
            legacy_user_id = None
            if existing_user:
                if existing_user.is_active or existing_user.role != payload.role:
                    raise HTTPException(
                        status_code=409,
                        detail="This email already belongs to an active account or a different role.",
                    )
                legacy_user_id = existing_user.id

        # Revoke all previous unused links before issuing the new one.
        db.query(StaffInvitation).filter(
            StaffInvitation.email == email,
            StaffInvitation.accepted_at.is_(None),
            StaffInvitation.revoked_at.is_(None),
        ).update({"revoked_at": now}, synchronize_session=False)

        raw_token = secrets.token_urlsafe(32)
        expires_at = now + timedelta(hours=24)
        invitation_url = _build_invitation_url(raw_token)
        db.add(StaffInvitation(
            user_id=legacy_user_id,
            email=email,
            full_name=full_name,
            role=payload.role,
            department_id=department.id,
            token_hash=hashlib.sha256(raw_token.encode("utf-8")).hexdigest(),
            expires_at=expires_at,
            created_by_user_id=system_admin.id,
        ))

        email_status = "not_applicable"
        event_id = None
        if payload.role == "officer":
            # Queue the email in the same transaction, but isolate queue errors
            # so the admin still receives a valid activation link to share.
            try:
                with db.begin_nested():
                    event = queue_automation_event(
                        db,
                        event_type="staff.officer_invited",
                        data={
                            "recipient": {"name": full_name, "email": email},
                            "department": {"id": department.id, "name": department.name},
                            "activation": {
                                "required": True,
                                "url": invitation_url,
                                "expires_at": expires_at.isoformat(),
                            },
                            "dashboard_url": os.getenv("FRONTEND_ORIGINS", "").split(",")[0].strip().rstrip("/"),
                        },
                    )
                    event_id = event.event_id
                email_status = "queued"
            except Exception:
                email_status = "not_queued"
                # The activation link remains valid and is returned to the admin.
                import logging
                logging.getLogger(__name__).exception(
                    "Could not queue officer invitation email for %s", email
                )

        db.commit()

        if event_id and background_tasks is not None:
            background_tasks.add_task(dispatch_automation_event, event_id)

        user_id = legacy_user_id
        return {
            "message": (
                "Officer registered and activation link generated. Email notification queued; delivery is not yet confirmed."
                if payload.role == "officer" and email_status == "queued"
                else "Officer registered and activation link generated. Email could not be queued; copy and share the link below."
                if payload.role == "officer"
                else "Invitation generated. The staff account will be created after the recipient sets a password and activates the link."
            ),
            "invitation_url": invitation_url,
            "expires_at": expires_at,
            "email_status": email_status,
            "user": {
                "id": user_id,
                "full_name": full_name,
                "email": email,
                "role": payload.role,
                "department_id": department.id,
                "is_active": False,
            },
        }
    except HTTPException:
        db.rollback()
        raise
    except RuntimeError as exc:
        db.rollback()
        raise HTTPException(status_code=503, detail=str(exc))
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Unable to create the staff invitation.",
        )

@router.post("/users", status_code=201)
def invite_staff_user(
    payload: CreateStaffRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    system_admin: User = Depends(require_system_admin),
):
    return _create_staff_invitation(payload, db, system_admin, background_tasks)


@router.post("/users/bulk", status_code=201)
def invite_staff_users_bulk(
    payload: BulkCreateStaffRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    system_admin: User = Depends(require_system_admin),
):
    """Create staff invitations row-by-row; one invalid row does not cancel others."""
    results = []
    seen_emails = set()

    for row_number, staff in enumerate(payload.staff, start=1):
        email = str(staff.email).strip().lower()
        if email in seen_emails:
            results.append({
                "row": row_number,
                "status": "failed",
                "full_name": staff.full_name,
                "email": email,
                "role": staff.role,
                "detail": "This email appears more than once in the uploaded CSV.",
            })
            continue
        seen_emails.add(email)

        try:
            invitation = _create_staff_invitation(staff, db, system_admin, background_tasks)
            invited_user = invitation["user"]
            results.append({
                "row": row_number,
                "status": "created",
                "full_name": invited_user["full_name"],
                "email": invited_user["email"],
                "role": invited_user["role"],
                "department_id": invited_user["department_id"],
                "invitation_url": invitation["invitation_url"],
                "expires_at": invitation["expires_at"],
                "email_status": invitation.get("email_status"),
            })
        except HTTPException as exc:
            db.rollback()
            results.append({
                "row": row_number,
                "status": "failed",
                "full_name": staff.full_name,
                "email": email,
                "role": staff.role,
                "detail": str(exc.detail),
            })
        except Exception:
            db.rollback()
            results.append({
                "row": row_number,
                "status": "failed",
                "full_name": staff.full_name,
                "email": email,
                "role": staff.role,
                "detail": "Unable to create the staff invitation for this row.",
            })

    created_count = sum(item["status"] == "created" for item in results)
    failed_count = len(results) - created_count
    return {
        "message": f"Created {created_count} invitation(s); {failed_count} row(s) failed.",
        "created_count": created_count,
        "failed_count": failed_count,
        "results": results,
    }



class ConfirmedDepartmentDependency(BaseModel):
    task_department_code: str = Field(min_length=1, max_length=32)
    depends_on_department_code: str = Field(min_length=1, max_length=32)


class GrievanceReviewRequest(BaseModel):
    action: str
    category_code: str | None = None
    priority: str | None = None
    note: str | None = Field(default=None, max_length=2000)
    priority_override_reason: str | None = Field(default=None, max_length=2000)
    confirmed_dependencies: list[ConfirmedDepartmentDependency] = Field(default_factory=list, max_length=30)


class GrievanceInformationRequest(BaseModel):
    note: str = Field(min_length=10, max_length=2000)


def _append_review_history(grievance: Grievance, actor: User, action: str, metadata: dict | None = None):
    history = list(grievance.review_history or [])
    history.append({
        "action": action,
        "actor_user_id": actor.id,
        "actor_name": actor.full_name,
        "occurred_at": datetime.now(timezone.utc).isoformat(),
        "metadata": metadata or {},
    })
    # Bound the audit payload while retaining the latest complete review events.
    grievance.review_history = history[-100:]


@router.get("/grievances/review-queue")
def list_grievance_review_queue(
    db: Session = Depends(get_db),
    system_admin: User = Depends(require_system_admin),
):
    """Return a risk-ranked review queue with separate urgency and privacy signals."""
    now = datetime.now(timezone.utc)
    grievances = db.query(Grievance).filter(
        Grievance.status == "pending_review"
    ).all()

    category_codes = {item.category_code for item in grievances if item.category_code}
    categories = db.query(GrievanceCategory).filter(
        GrievanceCategory.category_code.in_(category_codes)
    ).all() if category_codes else []
    category_by_code = {item.category_code: item for item in categories}

    reviewer_ids = {
        item.review_assigned_to_user_id
        for item in grievances
        if item.review_assigned_to_user_id is not None
    }
    reviewers = db.query(User).filter(User.id.in_(reviewer_ids)).all() if reviewer_ids else []
    reviewer_names = {item.id: item.full_name for item in reviewers}

    result = []
    for item in grievances:
        triage = score_human_review_item(
            item,
            category=category_by_code.get(item.category_code),
            now=now,
        )
        result.append({
            "id": item.id,
            "citizen_id": item.citizen_id,
            "title": staff_view(item, item.title),
            "description": staff_view(item, item.description),
            "location": staff_view(item, item.location),
            "category_code": item.category_code,
            "priority": item.priority,
            "is_sensitive": item.is_sensitive,
            "identity_hiding": item.identity_hiding,
            "requires_human_review": item.requires_human_review,
            "ai_review_data": staff_view(item, item.ai_review_data or {}),
            "created_at": item.created_at,
            "review_assigned_to_user_id": item.review_assigned_to_user_id,
            "review_assigned_to_name": reviewer_names.get(item.review_assigned_to_user_id),
            "review_assigned_at": item.review_assigned_at,
            "review_stage": item.review_stage or "queued",
            "review_history": staff_view(item, (item.review_history or [])[-10:]),
            **triage,
        })

    # Priority band first, then score, then the earliest SLA deadline, then oldest.
    band_order = {"P0": 0, "P1": 1, "P2": 2, "P3": 3, "P4": 4}
    def sort_key(row):
        remaining = row.get("sla_remaining_hours")
        created_at = row.get("created_at")
        if created_at is None:
            created_timestamp = float("inf")
        else:
            if created_at.tzinfo is None:
                created_at = created_at.replace(tzinfo=timezone.utc)
            created_timestamp = created_at.timestamp()
        return (
            band_order.get(row.get("triage_band"), 5),
            -row.get("triage_score", 0),
            remaining if remaining is not None else float("inf"),
            created_timestamp,
        )
    result.sort(key=sort_key)
    return result


@router.post("/grievances/{grievance_id}/claim-review")
def claim_grievance_review(
    grievance_id: int,
    db: Session = Depends(get_db),
    system_admin: User = Depends(require_system_admin),
):
    """Atomically assign a pending review item to the current System Admin."""
    grievance = db.query(Grievance).filter(
        Grievance.id == grievance_id,
        Grievance.status == "pending_review",
    ).with_for_update().first()
    if not grievance:
        raise HTTPException(status_code=404, detail="Pending review grievance not found.")
    if grievance.review_assigned_to_user_id not in (None, system_admin.id):
        reviewer = db.query(User).filter(
            User.id == grievance.review_assigned_to_user_id
        ).first()
        raise HTTPException(
            status_code=409,
            detail=f"This grievance is already being reviewed by {reviewer.full_name if reviewer else 'another System Admin'}.",
        )

    now = datetime.now(timezone.utc)
    if grievance.review_assigned_to_user_id is None:
        grievance.review_assigned_to_user_id = system_admin.id
        grievance.review_assigned_at = now
        grievance.review_stage = "claimed"
        _append_review_history(grievance, system_admin, "claimed")
        db.commit()
    return {
        "success": True,
        "review_assigned_to_user_id": grievance.review_assigned_to_user_id,
        "review_assigned_to_name": system_admin.full_name,
        "review_stage": grievance.review_stage,
    }


@router.post("/grievances/{grievance_id}/release-review")
def release_grievance_review(
    grievance_id: int,
    db: Session = Depends(get_db),
    system_admin: User = Depends(require_system_admin),
):
    """Release a claimed review item back to the shared queue."""
    grievance = db.query(Grievance).filter(
        Grievance.id == grievance_id,
        Grievance.status == "pending_review",
    ).with_for_update().first()
    if not grievance:
        raise HTTPException(status_code=404, detail="Pending review grievance not found.")
    if grievance.review_assigned_to_user_id != system_admin.id:
        raise HTTPException(status_code=403, detail="Only the assigned reviewer can release this grievance.")

    _append_review_history(grievance, system_admin, "released")
    grievance.review_assigned_to_user_id = None
    grievance.review_assigned_at = None
    grievance.review_stage = "queued"
    db.commit()
    return {"success": True, "review_stage": "queued"}


@router.get("/grievances/silent-citizens")
def list_silent_citizen_cases(
    db: Session = Depends(get_db),
    system_admin: User = Depends(require_system_admin),
):
    """List unanswered information requests requiring follow-up or human attention."""
    grievances = db.query(Grievance).filter(
        Grievance.status == "pending_review",
        Grievance.review_stage == "awaiting_citizen",
    ).order_by(Grievance.created_at.asc()).all()
    rows = []
    for item in grievances:
        request_event = next(
            (
                event for event in reversed(item.review_history or [])
                if isinstance(event, dict) and event.get("action") == "information_requested"
            ),
            None,
        )
        if not request_event:
            continue
        metadata = request_event.get("metadata") if isinstance(request_event.get("metadata"), dict) else {}
        if metadata.get("response"):
            continue
        triage = score_human_review_item(item)
        urgent = (
            bool(metadata.get("urgent_case"))
            or str(item.priority or "").strip().lower() in {"urgent", "critical"}
            or triage.get("triage_band") in {"P0", "P1"}
        )
        reminders = metadata.get("reminders_sent")
        protected_case = bool(item.is_sensitive or item.identity_hiding)
        rows.append({
            "grievance_id": item.id,
            "title": "Confidential grievance" if protected_case else item.title,
            "priority": item.priority,
            "triage_band": triage.get("triage_band"),
            "urgent_case": urgent,
            "human_attention_required": bool(metadata.get("human_attention_required")),
            "request_note": (
                "A protected information request is awaiting a citizen response."
                if protected_case
                else metadata.get("request_note")
            ),
            "requested_at": metadata.get("requested_at") or request_event.get("occurred_at"),
            "response_deadline_at": metadata.get("response_deadline_at"),
            "reminder_count": len(reminders) if isinstance(reminders, list) else 0,
            "silence_status": metadata.get("silence_status", "awaiting_response"),
            "review_stage": item.review_stage,
        })
    rows.sort(key=lambda row: (
        not row["human_attention_required"],
        not row["urgent_case"],
        row["response_deadline_at"] or "9999",
    ))
    return rows


@router.post("/grievances/{grievance_id}/request-information")
def request_grievance_information(
    grievance_id: int,
    payload: GrievanceInformationRequest,
    db: Session = Depends(get_db),
    system_admin: User = Depends(require_system_admin),
):
    """Pause the review decision and ask the citizen for a specific clarification."""
    grievance = db.query(Grievance).filter(
        Grievance.id == grievance_id,
        Grievance.status == "pending_review",
    ).with_for_update().first()
    if not grievance:
        raise HTTPException(status_code=404, detail="Pending review grievance not found.")
    if grievance.review_assigned_to_user_id != system_admin.id:
        raise HTTPException(status_code=409, detail="Claim this grievance before requesting information.")
    if grievance.review_stage == "awaiting_citizen":
        raise HTTPException(status_code=409, detail="This grievance is already waiting for a citizen response.")

    note = payload.note.strip()
    if len(note) < 10:
        raise HTTPException(status_code=422, detail="Explain what information the citizen needs to provide.")
    now = datetime.now(timezone.utc)
    triage = score_human_review_item(grievance, now=now)
    urgent_case = (
        str(grievance.priority or "").strip().lower() in {"urgent", "critical"}
        or triage.get("triage_band") in {"P0", "P1"}
    )
    def _bounded_followup_hours(name, default, minimum, maximum):
        try:
            value = int(os.getenv(name, str(default)))
        except (TypeError, ValueError):
            value = default
        return max(minimum, min(maximum, value))

    first_reminder_hours = _bounded_followup_hours(
        "CITIZEN_FIRST_REMINDER_HOURS", 24, 1, 168
    )
    second_reminder_hours = _bounded_followup_hours(
        "CITIZEN_SECOND_REMINDER_HOURS", 48, first_reminder_hours + 1, 336
    )
    response_deadline_hours = _bounded_followup_hours(
        "CITIZEN_RESPONSE_DEADLINE_HOURS", 72, second_reminder_hours + 1, 720
    )
    _append_review_history(
        grievance,
        system_admin,
        "information_requested",
        {
            "request_note": note,
            "requested_at": now.isoformat(),
            "response_deadline_at": (now + timedelta(hours=response_deadline_hours)).isoformat(),
            "reminder_intervals_hours": [first_reminder_hours, second_reminder_hours],
            "reminders_sent": [],
            "silence_status": "awaiting_response",
            "human_attention_required": False,
            "urgent_case": urgent_case,
        },
    )
    grievance.review_stage = "awaiting_citizen"
    db.add(Notification(
        user_id=grievance.citizen_id,
        grievance_id=grievance.id,
        type="review",
        title="Additional information needed for your grievance",
        message=(
            f"System Admin needs more information for grievance #{grievance.id}: "
            f"{note} Open the grievance details page to submit your response."
        )[:1000],
    ))
    db.commit()
    return {
        "success": True,
        "message": "Information request sent to the citizen.",
        "review_stage": grievance.review_stage,
    }


def _create_approved_department_tasks(
    db: Session,
    grievance: Grievance,
    actor: User,
    confirmed_dependencies: list[ConfirmedDepartmentDependency],
) -> dict:
    """Create tasks for additional departments after the System Admin approves.

    The primary department remains the owner of the parent grievance and uses
    the existing Resolution workflow. This avoids a duplicate primary-department
    task while giving every additional affected department its own work item.
    """
    review_data = dict(grievance.ai_review_data or {})
    if review_data.get("multi_department_detection_status") != "completed":
        return {
            "status": "skipped",
            "reason": "multi_department_analysis_unavailable",
            "created_task_ids": [],
            "created_count": 0,
            "unconfirmed_dependencies": [],
        }

    raw_impacts = review_data.get("multi_department_impacts")
    if not isinstance(raw_impacts, list):
        raw_impacts = []
    active_departments = db.query(Department).filter(
        Department.is_active.is_(True)
    ).all()
    department_by_code = {
        str(item.department_code or "").strip().upper(): item
        for item in active_departments
    }
    primary_department = db.query(Department).filter(
        Department.id == grievance.department_id
    ).first()
    if primary_department is None:
        raise HTTPException(
            status_code=409,
            detail="The approved primary department is missing from the department directory.",
        )
    primary_code = str(primary_department.department_code or "").strip().upper()

    impacts_by_code: dict[str, tuple[dict, Department]] = {}
    for impact in raw_impacts:
        if not isinstance(impact, dict):
            continue
        code = str(impact.get("department_code") or "").strip().upper()
        department = department_by_code.get(code)
        if code and department is not None and code not in impacts_by_code:
            impacts_by_code[code] = (impact, department)

    additional_impacts = [
        (code, impact, department)
        for code, (impact, department) in impacts_by_code.items()
        if department.id != grievance.department_id
    ]
    if not additional_impacts:
        return {
            "status": "single_department",
            "reason": "no_additional_department_impacts",
            "created_task_ids": [],
            "created_count": 0,
            "unconfirmed_dependencies": [],
        }

    suggestions = review_data.get("multi_department_suggested_dependencies")
    if not isinstance(suggestions, list):
        suggestions = []
    suggested_pairs = {
        (
            str(edge.get("task_department_code") or "").strip().upper(),
            str(edge.get("depends_on_department_code") or "").strip().upper(),
        )
        for edge in suggestions
        if isinstance(edge, dict)
    }
    selected_pairs = [
        (
            item.task_department_code.strip().upper(),
            item.depends_on_department_code.strip().upper(),
        )
        for item in confirmed_dependencies
    ]
    if len(set(selected_pairs)) != len(selected_pairs):
        raise HTTPException(status_code=422, detail="A dependency can be confirmed only once.")

    # Secondary tasks can depend on another secondary task, or on the primary
    # grievance workflow. The reverse direction (the parent workflow waiting on
    # a secondary task) is not represented by this task-centric model and remains
    # advisory rather than blocking the primary department's own resolution.
    parent_dependency_pairs: set[tuple[str, str]] = set()
    primary_waiting_pairs: set[tuple[str, str]] = set()
    representable_selected_pairs: list[tuple[str, str]] = []
    for waiting_code, prerequisite_code in selected_pairs:
        if (waiting_code, prerequisite_code) not in suggested_pairs:
            raise HTTPException(status_code=422, detail="Only dependencies suggested by the impact analysis can be confirmed.")
        if waiting_code not in impacts_by_code or prerequisite_code not in impacts_by_code:
            raise HTTPException(status_code=422, detail="A confirmed dependency must reference detected departments.")
        if prerequisite_code == primary_code and waiting_code != primary_code:
            parent_dependency_pairs.add((waiting_code, prerequisite_code))
            continue
        if waiting_code == primary_code:
            primary_waiting_pairs.add((waiting_code, prerequisite_code))
            continue
        if prerequisite_code == primary_code:
            primary_waiting_pairs.add((waiting_code, prerequisite_code))
            continue
        representable_selected_pairs.append((waiting_code, prerequisite_code))
    selected_pairs = representable_selected_pairs

    existing_tasks = db.query(GrievanceTask).filter(
        GrievanceTask.grievance_id == grievance.id
    ).order_by(GrievanceTask.created_at, GrievanceTask.id).all()
    task_by_department: dict[int, GrievanceTask] = {}
    for existing in existing_tasks:
        if existing.status == "cancelled":
            continue
        current = task_by_department.get(existing.department_id)
        if current is None or (current.status == "completed" and existing.status != "completed"):
            task_by_department[existing.department_id] = existing

    task_by_code: dict[str, GrievanceTask] = {}
    created_task_ids: list[int] = []
    deadline = grievance.sla_due_at or (datetime.now(timezone.utc) + timedelta(days=7))
    task_priority = {
        "low": "low",
        "medium": "medium",
        "high": "high",
        "urgent": "critical",
        "critical": "critical",
    }.get(str(grievance.priority or "medium").lower(), "medium")

    for code, impact, department in additional_impacts:
        existing = task_by_department.get(department.id)
        if existing is not None:
            task_by_code[code] = existing
            continue

        service = str(impact.get("service") or department.name).strip()
        work_summary = str(impact.get("work_summary") or "").strip()
        evidence = str(impact.get("evidence") or "").strip()
        description = "\n".join([
            "Service: " + service,
            "Proposed work: " + (work_summary or "Inspect and verify the reported impact."),
            "Citizen evidence: " + evidence if evidence else "Basis: validated department impact; confirm exact work scope.",
        ])[:5000]
        task = GrievanceTask(
            grievance_id=grievance.id,
            title=(work_summary or service or department.name)[:200],
            description=description,
            department_id=department.id,
            created_by_user_id=actor.id,
            deadline=deadline,
            status="ready",
            priority=task_priority,
            required_for_closure=True,
        )
        db.add(task)
        db.flush()
        task_by_department[department.id] = task
        task_by_code[code] = task
        created_task_ids.append(task.id)
        db.add(AuditLog(
            task_id=task.id,
            grievance_id=grievance.id,
            actor_user_id=actor.id,
            action="task_created_after_human_review",
            details={
                "department_id": department.id,
                "department_code": code,
                "source": "validated_multi_department_impact",
            },
        ))
        admin_ids = db.query(DepartmentAdmin.user_id).filter(
            DepartmentAdmin.department_id == department.id
        ).all()
        for (admin_user_id,) in admin_ids:
            db.add(Notification(
                user_id=admin_user_id,
                grievance_id=grievance.id,
                task_id=task.id,
                type="task",
                title="New cross-department task received",
                message=(
                    "Grievance #" + str(grievance.id)
                    + " includes work for your department. Assign an officer to task #"
                    + str(task.id) + ": " + task.title
                )[:1000],
            ))

    existing_edges = db.query(
        TaskDependency.task_id,
        TaskDependency.depends_on_task_id,
    ).join(
        GrievanceTask,
        GrievanceTask.id == TaskDependency.task_id,
    ).filter(
        GrievanceTask.grievance_id == grievance.id
    ).all()
    graph_edges = [(waiting_id, prerequisite_id) for waiting_id, prerequisite_id in existing_edges]
    confirmed_records = []
    for waiting_code, prerequisite_code in selected_pairs:
        waiting_task = task_by_code.get(waiting_code)
        prerequisite_task = task_by_code.get(prerequisite_code)
        if waiting_task is None or prerequisite_task is None:
            raise HTTPException(status_code=422, detail="Both departments in a confirmed dependency must have a task.")
        if waiting_task.status not in {"ready", "blocked"}:
            raise HTTPException(
                status_code=409,
                detail="Dependencies cannot be added after the dependent task has started.",
            )
        if dependency_would_create_cycle(graph_edges, waiting_task.id, prerequisite_task.id):
            raise HTTPException(status_code=422, detail="The confirmed dependency selection would create a cycle.")
        existing_edge = db.query(TaskDependency.id).filter(
            TaskDependency.task_id == waiting_task.id,
            TaskDependency.depends_on_task_id == prerequisite_task.id,
        ).first()
        if existing_edge is None:
            db.add(TaskDependency(
                task_id=waiting_task.id,
                depends_on_task_id=prerequisite_task.id,
                created_by_user_id=actor.id,
            ))
            graph_edges.append((waiting_task.id, prerequisite_task.id))
        if prerequisite_task.status != "completed":
            waiting_task.status = "blocked"
        confirmed_records.append({
            "task_department_code": waiting_code,
            "depends_on_department_code": prerequisite_code,
        })

    for waiting_code, prerequisite_code in parent_dependency_pairs:
        waiting_task = task_by_code.get(waiting_code)
        if waiting_task is None:
            raise HTTPException(
                status_code=422,
                detail="A task waiting on the primary department must have an additional department task.",
            )
        existing_parent_edge = db.query(TaskParentDependency.id).filter(
            TaskParentDependency.task_id == waiting_task.id,
            TaskParentDependency.depends_on_grievance_id == grievance.id,
        ).first()
        if existing_parent_edge is None:
            db.add(TaskParentDependency(
                task_id=waiting_task.id,
                depends_on_grievance_id=grievance.id,
                created_by_user_id=actor.id,
            ))
        if grievance.status not in {"awaiting_citizen", "resolved"}:
            waiting_task.status = "blocked"
        confirmed_records.append({
            "task_department_code": waiting_code,
            "depends_on_department_code": prerequisite_code,
            "dependency_type": "parent_grievance_workflow",
        })

    confirmed_set = set(selected_pairs) | parent_dependency_pairs
    unconfirmed = []
    for edge in suggestions:
        if not isinstance(edge, dict):
            continue
        pair = (
            str(edge.get("task_department_code") or "").strip().upper(),
            str(edge.get("depends_on_department_code") or "").strip().upper(),
        )
        if pair in confirmed_set:
            continue
        reason = edge.get("reason") or ""
        if pair in primary_waiting_pairs:
            reason = (
                "The primary department is the parent grievance workflow, not a "
                "secondary task. A prerequisite that makes the parent workflow "
                "wait for a secondary task remains advisory and is not enforced."
            )
        unconfirmed.append({
            "task_department_code": pair[0],
            "depends_on_department_code": pair[1],
            "reason": reason,
        })
    routing = {
        "status": "completed",
        "primary_department_id": grievance.department_id,
        "created_task_ids": created_task_ids,
        "created_count": len(created_task_ids),
        "additional_department_ids": sorted(
            department.id for _, _, department in additional_impacts
        ),
        "confirmed_dependencies": confirmed_records,
        "unconfirmed_dependencies": unconfirmed,
    }
    review_data["department_task_routing"] = routing
    grievance.ai_review_data = review_data
    return routing


@router.post("/grievances/{grievance_id}/review")
def review_grievance(
    grievance_id: int,
    payload: GrievanceReviewRequest,
    db: Session = Depends(get_db),
    system_admin: User = Depends(require_system_admin),
    background_tasks: BackgroundTasks = None,
):
    """Approve and route, or reject, a grievance held for human review."""
    action = payload.action.strip().lower()
    if action not in {"approve", "reject"}:
        raise HTTPException(status_code=422, detail="Action must be approve or reject.")

    grievance = db.query(Grievance).filter(
        Grievance.id == grievance_id,
        Grievance.status == "pending_review",
    ).with_for_update().first()
    if not grievance:
        raise HTTPException(status_code=404, detail="Pending review grievance not found.")
    if grievance.review_assigned_to_user_id != system_admin.id:
        raise HTTPException(
            status_code=409,
            detail="Claim this grievance before completing its review. This prevents duplicate decisions.",
        )
    if grievance.review_stage == "awaiting_citizen":
        raise HTTPException(
            status_code=409,
            detail="This review is paused until the citizen responds to the information request.",
        )

    previous_grievance_status = grievance.status
    department_task_routing = {
        "status": "not_applicable",
        "created_task_ids": [],
        "created_count": 0,
        "unconfirmed_dependencies": [],
    }
    try:
        category = None
        if action == "approve":
            if not payload.category_code:
                raise HTTPException(status_code=422, detail="Select the correct official category before approval.")
            category = db.query(GrievanceCategory).filter(
                GrievanceCategory.category_code == payload.category_code.strip().upper()
            ).first()
            if not category:
                raise HTTPException(status_code=422, detail="The selected category is not in the official category master.")

            recommended = score_human_review_item(
                grievance, category=category, now=datetime.now(timezone.utc)
            )["recommended_priority"]
            selected_priority = payload.priority or recommended
            if selected_priority not in {"low", "medium", "high", "urgent", "critical"}:
                raise HTTPException(status_code=422, detail="Priority must be low, medium, high, urgent, or critical.")
            if selected_priority != recommended and not (payload.priority_override_reason or "").strip():
                raise HTTPException(
                    status_code=422,
                    detail="Explain why you are overriding the recommended priority.",
                )

            grievance.category_code = category.category_code
            policy = live_policy.effective_policy(db, category)
            grievance.department_id = policy["department_id"]
            # Start the official resolution SLA from the original submission timestamp.
            sla_start = grievance.created_at or datetime.now(timezone.utc)
            grievance.sla_days_snapshot = policy["sla_days"]
            grievance.sla_due_at = sla_start + timedelta(days=policy["sla_days"])
            grievance.priority = selected_priority
            if selected_priority == "critical":
                grievance.priority = "urgent"
            grievance.status = "submitted"
            grievance.requires_human_review = False
            grievance.is_sensitive = bool(grievance.is_sensitive or category.sensitive)
            grievance.identity_hiding = bool(grievance.identity_hiding or category.identity_hiding)
            if policy["version"]:
                live_policy.upsert_work_order(db, grievance, policy["version"])

            admins = db.query(DepartmentAdmin.user_id).filter(
                DepartmentAdmin.department_id == policy["department_id"]
            ).all()
            for (admin_user_id,) in admins:
                db.add(Notification(
                    user_id=admin_user_id,
                    grievance_id=grievance.id,
                    type="assignment",
                    title="Reviewed grievance routed to your department",
                    message=f"System Admin approved grievance #{grievance.id} and sent it to your department queue.",
                ))
            department_task_routing = _create_approved_department_tasks(
                db,
                grievance,
                system_admin,
                payload.confirmed_dependencies,
            )
        else:
            if not payload.note or not payload.note.strip():
                raise HTTPException(status_code=422, detail="A rejection reason is required.")
            grievance.status = "rejected"
            grievance.review_note = payload.note.strip()

        grievance.reviewed_by_user_id = system_admin.id
        grievance.reviewed_at = datetime.now(timezone.utc)
        grievance.review_stage = "completed"
        if action == "approve":
            grievance.review_note = (payload.note or "").strip() or None
        _append_review_history(
            grievance,
            system_admin,
            "approved" if action == "approve" else "rejected",
            {
                "category_code": grievance.category_code,
                "priority": grievance.priority,
                "priority_override_reason": (payload.priority_override_reason or "").strip() or None,
                "review_note": (payload.note or "").strip() or None,
            },
        )
        email_event = queue_grievance_status_email_event(
            db, grievance, previous_grievance_status, grievance.status
        )
        db.commit()
        if action == "approve":
            # Human approval remains the explicit gate for clustering a reviewed
            # sensitive grievance. Clustering failure must not undo routing.
            try:
                clustering_result = cluster_grievance(
                    db, grievance, allow_reviewed_sensitive=True
                )
                review_data = dict(grievance.ai_review_data or {})
                review_data["incident_clustering"] = clustering_result
                grievance.ai_review_data = review_data
                db.commit()
            except Exception:
                db.rollback()
                clustering_result = {"status": "failed"}
        else:
            clustering_result = None
        if email_event is not None and background_tasks is not None:
            background_tasks.add_task(dispatch_automation_event, email_event.event_id)
        db.refresh(grievance)
        return {
            "message": (
                "Grievance approved and routed. Created "
                + str(department_task_routing.get("created_count", 0))
                + " additional department task(s)."
                + (
                    " "
                    + str(len(department_task_routing.get("unconfirmed_dependencies", [])))
                    + " suggested dependency link(s) remain advisory because they were not selected or cannot be represented against the primary department workflow."
                    if department_task_routing.get("unconfirmed_dependencies")
                    else ""
                )
                if action == "approve" and department_task_routing.get("created_count")
                else (
                    "Grievance approved and routed."
                    + (
                        " "
                        + str(len(department_task_routing.get("unconfirmed_dependencies", [])))
                        + " suggested dependency link(s) remain advisory because they were not selected or cannot be represented against the primary department workflow."
                        if department_task_routing.get("unconfirmed_dependencies")
                        else ""
                    )
                ) if action == "approve"
                else "Grievance rejected."
            ),
            "grievance_id": grievance.id,
            "status": grievance.status,
            "department_id": grievance.department_id,
            "department_task_routing": department_task_routing,
            "incident_clustering": clustering_result,
        }
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Unable to complete grievance review.")


@router.get("/observability/traces")
def list_observability_traces(
    limit: int = 25,
    page: int = 1,
    db: Session = Depends(get_db),
    system_admin: User = Depends(require_system_admin),
):
    """Return real Langfuse v4 observations grouped into trace rows for System Admin."""
    del db
    if not 1 <= limit <= 100 or page < 1:
        raise HTTPException(status_code=422, detail="Invalid pagination values.")

    project_id = os.getenv("LANGFUSE_PROJECT_ID", "").strip()
    secret_key = os.getenv("LANGFUSE_SECRET_KEY", "").strip()
    base_url = os.getenv("LANGFUSE_BASE_URL", "https://cloud.langfuse.com").strip().rstrip("/")
    if (
        os.getenv("LANGFUSE_ENABLED", "true").strip().lower() in {"0", "false", "no"}
        or not project_id
        or not secret_key
    ):
        return {
            "available": False,
            "message": "Langfuse is not configured for this environment.",
            "traces": [],
            "metrics": {"total": 0, "successful": 0, "failed": 0, "average_latency_seconds": None},
        }

    now = datetime.now(timezone.utc)
    from_time = now - timedelta(days=1)
    try:
        response = httpx.get(
            f"{base_url}/api/public/v2/observations",
            params={
                "fromStartTime": from_time.isoformat(),
                "toStartTime": now.isoformat(),
                "limit": 1000,
                "fields": "core,basic,trace_context",
            },
            auth=(project_id, secret_key),
            headers={"langfuse-project-id": project_id},
            timeout=httpx.Timeout(20.0, connect=5.0),
        )
        response.raise_for_status()
        payload = response.json()
        observation_rows = payload.get("data", []) if isinstance(payload, dict) else []
        grouped = {}

        for observation in observation_rows:
            if not isinstance(observation, dict):
                continue
            trace_id = observation.get("traceId")
            if not trace_id:
                continue
            item = grouped.setdefault(trace_id, {
                "id": trace_id,
                "name": observation.get("traceName") or None,
                "timestamp": observation.get("startTime"),
                "start": None,
                "end": None,
                "failed": False,
            })
            start_value = observation.get("startTime")
            end_value = observation.get("endTime")
            if start_value and (item["start"] is None or start_value < item["start"]):
                item["start"] = start_value
                item["timestamp"] = start_value
            if end_value and (item["end"] is None or end_value > item["end"]):
                item["end"] = end_value
            if observation.get("parentObservationId") is None:
                item["name"] = item["name"] or observation.get("name")
            item["failed"] = item["failed"] or str(observation.get("level", "")).upper() == "ERROR"

        traces = []
        latencies = []
        failed_count = 0
        ordered = sorted(
            grouped.values(),
            key=lambda item: item["timestamp"] or "",
            reverse=True,
        )
        total_items = len(ordered)
        start_index = (page - 1) * limit
        selected = ordered[start_index:start_index + limit]
        for item in selected:
            latency = None
            if item["start"] and item["end"]:
                try:
                    latency = max(
                        0.0,
                        (datetime.fromisoformat(item["end"].replace("Z", "+00:00")) -
                         datetime.fromisoformat(item["start"].replace("Z", "+00:00"))).total_seconds(),
                    )
                except (TypeError, ValueError):
                    latency = None
            if latency is not None:
                latencies.append(latency)
            failed_count += int(item["failed"])
            traces.append({
                "id": item["id"],
                "name": item["name"] or "Grievance workflow",
                "timestamp": item["timestamp"],
                "latency": latency,
                "status": "failed" if item["failed"] else "recorded",
                "trace_url": f"{base_url}/project/{project_id}/traces/{item['id']}",
            })

        return {
            "available": True,
            "traces": traces,
            "pagination": {"page": page, "limit": limit, "total_items": total_items},
            "metrics": {
                "total": total_items,
                "successful": total_items - failed_count,
                "failed": failed_count,
                "average_latency_seconds": round(sum(latencies) / len(latencies), 3) if latencies else None,
            },
            "window": {"from": from_time.isoformat(), "to": now.isoformat()},
        }
    except httpx.HTTPStatusError as exc:
        logger_status = exc.response.status_code
        raise HTTPException(
            status_code=502,
            detail=f"Langfuse Observations API returned HTTP {logger_status}. Verify the project ID, secret key and regional base URL.",
        ) from exc
    except (httpx.HTTPError, ValueError) as exc:
        raise HTTPException(
            status_code=502,
            detail="Unable to retrieve observability data from Langfuse right now.",
        ) from exc
