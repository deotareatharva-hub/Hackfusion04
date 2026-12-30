import json
from pathlib import Path

from fastapi import APIRouter, Body, Depends, File, Form, HTTPException, UploadFile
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
from app.services.observability import trace_operation
from app.services.policy_csv import CsvPolicyValidationError, validate_policy_csv_files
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
@trace_operation(
    "live-policy.api-apply-update",
    input_builder=lambda payload, db, admin: {
        "version": payload.get("version") if isinstance(payload, dict) and isinstance(payload.get("version"), int) else None,
        "change_count": len(payload.get("changes", [])) if isinstance(payload.get("changes"), list) else 0,
    },
    metadata={"feature": "live_policy"},
)
def apply_update(payload: dict = Body(...), db: Session = Depends(get_db),
                 admin: User = Depends(_require_system_admin)):
    try:
        return live_policy.apply_update(db, payload, admin.id)
    except live_policy.UpdateRejected as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail=f"{exc.message} Previous rules (version {live_policy.active_version(db)}) remain active.",
        ) from exc


@router.post("/api/policy/csv/validate")
@trace_operation(
    "live-policy.csv-validation",
    input_builder=lambda version, files, db, _: {
        "version": version,
        "selected_file_count": len(files),
    },
    metadata={"feature": "live_policy", "stage": "validation"},
)
async def validate_csv_policy(
    version: int = Form(...),
    files: list[UploadFile] = File(...),
    db: Session = Depends(get_db),
    _: User = Depends(_require_system_admin),
):
    """Validate a complete CSV snapshot without changing active policy or data."""
    if version not in {2, 3, 4}:
        raise HTTPException(status_code=422, detail="Only policy versions V2, V3 and V4 are supported.")
    active = live_policy.active_version(db)
    if version != active + 1:
        raise HTTPException(
            status_code=409,
            detail=f"V{version} cannot be validated for activation while V{active} is active. Apply V{active + 1} first.",
        )
    if len(files) != 4:
        raise HTTPException(status_code=422, detail="Select exactly four configuration CSV files together.")
    contents = {}
    for upload in files:
        name = Path(upload.filename or "").name
        if name in contents:
            raise HTTPException(status_code=422, detail=f"{name} was selected more than once.")
        # Read at most one byte beyond the limit so oversized uploads cannot
        # consume unbounded memory before the size check.
        raw = await upload.read(5 * 1024 * 1024 + 1)
        if len(raw) > 5 * 1024 * 1024:
            raise HTTPException(status_code=413, detail=f"{name} exceeds the 5 MB file limit.")
        contents[name] = raw
    try:
        snapshot = validate_policy_csv_files(contents, version)
    except CsvPolicyValidationError as exc:
        raise HTTPException(status_code=422, detail={
            "message": "CSV validation failed. The active policy was not changed.",
            "errors": exc.errors,
        }) from exc

    return {
        "status": "valid",
        "version": version,
        "active_version": active,
        "counts": {
            "departments": len(snapshot["departments"]),
            "fields": len(snapshot["fields"]),
            "categories": len(snapshot["categories"]),
            "local_rules": len(snapshot["local_rules"]),
        },
        "files": sorted(contents),
        "message": f"All four CSV files passed validation. V{version} is ready for the activation step.",
    }


@router.post("/api/policy/csv/activate")
@trace_operation(
    "live-policy.csv-activation-api",
    input_builder=lambda version, files, db, admin: {
        "version": version,
        "selected_file_count": len(files),
    },
    metadata={"feature": "live_policy", "stage": "activation"},
)
async def activate_csv_policy(
    version: int = Form(...),
    files: list[UploadFile] = File(...),
    db: Session = Depends(get_db),
    admin: User = Depends(_require_system_admin),
):
    """Revalidate and atomically activate the complete four-file CSV snapshot."""
    if version not in {2, 3, 4}:
        raise HTTPException(status_code=422, detail="Only policy versions V2, V3 and V4 are supported.")
    # Check the checksum before sequential-version enforcement in the service.
    # Re-uploading an already applied snapshot must be idempotent.
    if len(files) != 4:
        raise HTTPException(status_code=422, detail="Select exactly four configuration CSV files together.")
    contents = {}
    for upload in files:
        name = Path(upload.filename or "").name
        if name in contents:
            raise HTTPException(status_code=422, detail=f"{name} was selected more than once.")
        # Read at most one byte beyond the limit so oversized uploads cannot
        # consume unbounded memory before the size check.
        raw = await upload.read(5 * 1024 * 1024 + 1)
        if len(raw) > 5 * 1024 * 1024:
            raise HTTPException(status_code=413, detail=f"{name} exceeds the 5 MB file limit.")
        contents[name] = raw
    try:
        snapshot = validate_policy_csv_files(contents, version)
        return live_policy.apply_csv_snapshot(db, snapshot, admin.id)
    except CsvPolicyValidationError as exc:
        raise HTTPException(status_code=422, detail={
            "message": "CSV validation failed. The active policy was not changed.",
            "errors": exc.errors,
        }) from exc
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
    active_fields = live_policy.load_rules(db).get((case.category_code or "").upper(), {}).get("fields", [])
    allowed = {field["key"] for field in active_fields}
    unknown = sorted(set(data.answers) - allowed)
    if unknown:
        raise HTTPException(status_code=422, detail="Unknown policy field(s): " + ", ".join(unknown))
    missing = {f["key"] for f in live_policy.missing_fields(db, case)}
    # Only missing details are accepted; saved answers are never overwritten.
    candidate_answers = {k: v for k, v in data.answers.items() if k in missing}
    try:
        new_answers = live_policy.validate_policy_answers(db, case, candidate_answers)
    except live_policy.UpdateRejected as exc:
        raise HTTPException(status_code=422, detail=exc.message) from exc
    if new_answers:
        try:
            live_policy.save_answers(db, case.id, new_answers)
            flag_followup_text(case, list(new_answers.values()), "policy_answers", current_user.id)
            db.commit()
        except IntegrityError:
            db.rollback()  # A repeated request already saved the same answer.
    return _case_policy(db, case, current_user)
