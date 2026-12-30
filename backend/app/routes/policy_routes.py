import json
from pathlib import Path

from fastapi import APIRouter, Body, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models.department import Department
from app.models.grievance import Grievance
from app.models.policy import PolicyUpdate
from app.models.user import User
from app.routes.grievance_routes import get_visible_grievances
from app.security.untrusted_input import flag_followup_text, staff_view
from app.services import live_policy

router = APIRouter(tags=["Live Policy"])
SAMPLES_DIR = Path(__file__).resolve().parents[2] / "policy_updates"


def _require_system_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != "system_admin":
        raise HTTPException(status_code=403, detail="Only a System Admin can manage policy updates.")
    return current_user


@router.get("/api/policy/updates")
def list_updates(db: Session = Depends(get_db), _: User = Depends(_require_system_admin)):
    rows = db.query(PolicyUpdate).order_by(PolicyUpdate.id.desc()).limit(50).all()
    return {
        "active_version": live_policy.active_version(db),
        "updates": [
            {"id": r.id, "version": r.version, "status": r.status, "error": r.error,
             "created_at": r.created_at} for r in rows
        ],
    }


@router.get("/api/policy/samples")
def list_samples(_: User = Depends(_require_system_admin)):
    return [
        {"name": path.stem, "payload": json.loads(path.read_text(encoding="utf-8"))}
        for path in sorted(SAMPLES_DIR.glob("v*.json"))
    ]


@router.post("/api/policy/updates")
def apply_update(payload: dict = Body(...), db: Session = Depends(get_db),
                 admin: User = Depends(_require_system_admin)):
    try:
        return live_policy.apply_update(db, payload, admin.id)
    except live_policy.UpdateRejected as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail=f"{exc.message} Previous rules (version {live_policy.active_version(db)}) remain active.",
        ) from exc


@router.get("/api/policy/form")
def complaint_form(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    """Extra questions per category for the complaint form."""
    return {code: rule["fields"] for code, rule in live_policy.load_rules(db).items() if rule["fields"]}


def _visible_case(db, user, grievance_id) -> Grievance:
    case = get_visible_grievances(db, user).filter(Grievance.id == grievance_id).first()
    if not case:
        raise HTTPException(status_code=404, detail="Grievance not found.")
    return case


def _case_policy(db, case, user) -> dict:
    rules = live_policy.load_rules(db)
    is_owner = user.id == case.citizen_id
    # Supporters can follow a case but must not see or answer the owner's details.
    may_read = is_owner or user.role != "citizen"
    rule = rules.get((case.category_code or "").upper(), {})
    labels = {f["key"]: f["label"] for f in rule.get("fields", [])}
    answers = live_policy.answers_for(db, case.id) if may_read else {}
    department = (
        db.query(Department).filter(Department.id == case.department_id).first()
        if case.department_id else None
    )
    return {
        "grievance_id": case.id,
        "policy_version": rule.get("version"),
        "department": department.name if department else None,
        "sla_due_at": case.sla_due_at,
        "answers": [{"key": k, "label": labels.get(k, k.replace("_", " ").capitalize()), "value": v if is_owner else staff_view(case, v)}
                    for k, v in answers.items()],
        "missing_fields": live_policy.missing_fields(db, case, rules) if is_owner else [],
    }


@router.get("/api/grievances/{grievance_id}/policy")
def get_case_policy(grievance_id: int, db: Session = Depends(get_db),
                    current_user: User = Depends(get_current_user)):
    return _case_policy(db, _visible_case(db, current_user, grievance_id), current_user)


class AnswersRequest(BaseModel):
    answers: dict[str, str] = Field(min_length=1, max_length=10)


@router.post("/api/grievances/{grievance_id}/policy-answers")
def add_case_answers(grievance_id: int, data: AnswersRequest, db: Session = Depends(get_db),
                     current_user: User = Depends(get_current_user)):
    case = _visible_case(db, current_user, grievance_id)
    if current_user.id != case.citizen_id:
        raise HTTPException(status_code=403, detail="Only the complainant can add these details.")
    missing = {f["key"] for f in live_policy.missing_fields(db, case)}
    # Only missing details are accepted; saved answers are never overwritten.
    new_answers = {k: v.strip()[:500] for k, v in data.answers.items() if k in missing and v.strip()}
    if new_answers:
        try:
            live_policy.save_answers(db, case.id, new_answers)
            flag_followup_text(case, list(new_answers.values()), "policy_answers", current_user.id)
            db.commit()
        except IntegrityError:
            db.rollback()  # A repeated request already saved the same answer.
    return _case_policy(db, case, current_user)
