"""Live policy and schema updates.

Rules are read from the database on every request, so an applied update takes
effect without a code change or restart. Version 1 is the category master as
imported; each applied update layers its changes on top.
"""
import hashlib
import json
from datetime import datetime, timedelta, timezone

from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy.exc import IntegrityError

from app.models.department import Department
from app.models.grievance import Grievance
from app.models.grievance_escalation import GrievanceEscalation
from app.models.grievance_category import GrievanceCategory
from app.models.policy import GrievancePolicyAnswer, GrievanceWorkOrder, PolicyUpdate
from app.models.role_profiles import DepartmentAdmin
from app.models.workflow import Notification, Resolution
from app.services.observability import trace_operation

CLOSED_STATUSES = ["resolved", "rejected", "closed", "cancelled"]
# Department ownership can move only while no officer work has started.
REASSIGNABLE_STATUSES = {"submitted", "assigned"}


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, strict=True)


class FieldSpec(_Strict):
    key: str = Field(pattern=r"^[a-z][a-z0-9_]{1,49}$")
    label: str = Field(min_length=3, max_length=150)
    required: bool = True


class Change(_Strict):
    category_code: str = Field(min_length=2, max_length=20)
    department_code: str | None = Field(default=None, min_length=2, max_length=20)
    sla_days: int | None = Field(default=None, ge=1, le=365)
    add_fields: list[FieldSpec] = Field(default_factory=list, max_length=10)


class NewDepartment(_Strict):
    department_code: str = Field(min_length=2, max_length=20)
    name: str = Field(min_length=3, max_length=150)


class UpdateSpec(_Strict):
    version: int = Field(ge=2)
    note: str = Field(default="", max_length=500)
    departments: list[NewDepartment] = Field(default_factory=list, max_length=10)
    changes: list[Change] = Field(min_length=1, max_length=50)


class UpdateRejected(Exception):
    def __init__(self, message: str, status_code: int = 422):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _utc(value):
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def applied_updates(db) -> list:
    return (
        db.query(PolicyUpdate)
        .filter(PolicyUpdate.status == "applied")
        .order_by(PolicyUpdate.version)
        .all()
    )


def active_version(db) -> int:
    updates = applied_updates(db)
    return updates[-1].version if updates else 1


def load_rules(db) -> dict:
    """Return active dynamic fields while retaining support for legacy JSON updates."""
    updates = applied_updates(db)
    # A CSV snapshot is a complete replacement, not another incremental JSON layer.
    snapshot_update = next(
        (row for row in reversed(updates)
         if isinstance(row.payload, dict) and row.payload.get("kind") == "csv_policy_snapshot"),
        None,
    )
    rules: dict = {}
    if snapshot_update:
        fields_by_id = {f["field_id"]: f for f in snapshot_update.payload.get("fields", [])}
        for item in snapshot_update.payload.get("categories", []):
            fields = []
            for field_id in filter(None, item.get("required_fields", "").split("|")):
                definition = fields_by_id.get(field_id)
                if definition:
                    fields.append({
                        "key": field_id,
                        "label": definition.get("prompt", field_id),
                        "required": True,
                        "type": definition.get("type", "text"),
                        "constraint": definition.get("constraint", ""),
                    })
            rules[item["category_id"].upper()] = {
                "fields": fields,
                "version": snapshot_update.version,
                "evidence_mode": item.get("evidence_mode") or "default",
                "escalation_hours": item.get("escalation_hours") or "24|12",
            }
        return rules

    for update in updates:
        payload = update.payload if isinstance(update.payload, dict) else {}
        for change in payload.get("changes", []):
            code = change["category_code"].upper()
            rule = rules.setdefault(code, {"fields": []})
            for name in ("department_code", "sla_days"):
                if change.get(name) is not None:
                    rule[name] = change[name]
            rule["fields"].extend(change.get("add_fields") or [])
            rule["version"] = update.version
    return rules


def effective_policy(db, category, location: str | None = None) -> dict:
    """Resolve category defaults plus the active CSV local override for a new case."""
    code = str(getattr(category, "category_code", "")).upper()
    rule = load_rules(db).get(code, {})
    department_id = category.responsible_department_id
    department_name = getattr(category, "responsible_department", None)
    sla_days = int(rule.get("sla_days") or category.sla_days)
    require_review = False
    if rule.get("department_code"):
        department = db.query(Department).filter(
            Department.department_code == rule["department_code"]
        ).first()
        if department:
            department_id, department_name = department.id, department.name
    updates = applied_updates(db)
    snapshot_update = next(
        (row for row in reversed(updates)
         if isinstance(row.payload, dict) and row.payload.get("kind") == "csv_policy_snapshot"),
        None,
    )
    if snapshot_update:
        local = _local_rule_for_case(snapshot_update.payload, code, location)
        if local:
            department = db.query(Department).filter(
                Department.department_code == local["department_id"]
            ).first()
            if department:
                department_id, department_name = department.id, department.name
            sla_days = int(local["sla_days"])
            require_review = local["require_review"].lower() == "true"
    return {
        "department_id": department_id,
        "department_name": department_name,
        "sla_days": sla_days,
        "fields": rule.get("fields", []),
        "version": rule.get("version"),
        "require_review": require_review,
        "evidence_mode": rule.get("evidence_mode", "default"),
        "escalation_hours": rule.get("escalation_hours", "24|12"),
    }


def validate_policy_answers(db, grievance, answers: dict) -> dict:
    """Validate citizen answers against the active snapshot field definitions."""
    rules = load_rules(db)
    fields = rules.get(str(grievance.category_code or "").upper(), {}).get("fields", [])
    definitions = {item["key"]: item for item in fields}
    validated = {}
    problems = []
    for key, raw_value in answers.items():
        definition = definitions.get(key)
        if definition is None:
            continue
        if not isinstance(raw_value, str):
            problems.append(f"{definition['label']}: answer must be text.")
            continue
        value = raw_value.strip()
        kind = str(definition.get("type") or "text").lower()
        constraint = str(definition.get("constraint") or "")
        if not value:
            problems.append(f"{definition['label']}: answer cannot be empty.")
            continue
        if kind == "integer":
            try:
                number = int(value)
                if str(number) != value:
                    raise ValueError
                if constraint:
                    low, high = [int(part) for part in constraint.split("..", 1)]
                    if not low <= number <= high:
                        raise ValueError
            except (TypeError, ValueError):
                problems.append(f"{definition['label']}: enter a whole number" +
                                (f" from {constraint.replace('..', ' to ')}." if constraint else "."))
                continue
        elif kind == "boolean":
            if value.casefold() not in {"true", "false"}:
                problems.append(f"{definition['label']}: choose True or False.")
                continue
            value = value.casefold()
        elif kind == "enum":
            choices = [choice.strip() for choice in constraint.split("|") if choice.strip()]
            if value not in choices:
                problems.append(f"{definition['label']}: choose one of " + ", ".join(choices) + ".")
                continue
        validated[key] = value[:500]
    if problems:
        raise UpdateRejected("Some answers do not match the active policy: " + " ".join(problems))
    return validated


def save_answers(db, grievance_id: int, answers: dict) -> None:
    for key, value in answers.items():
        db.add(GrievancePolicyAnswer(grievance_id=grievance_id, field_key=key, value=value))


def upsert_work_order(db, grievance, version: int) -> None:
    order = db.query(GrievanceWorkOrder).filter(
        GrievanceWorkOrder.grievance_id == grievance.id
    ).first()
    if not order:
        order = GrievanceWorkOrder(grievance_id=grievance.id)
        db.add(order)
    order.department_id = grievance.department_id
    order.due_at = grievance.sla_due_at
    order.policy_version = version


def answers_for(db, grievance_id: int) -> dict:
    rows = db.query(GrievancePolicyAnswer).filter(
        GrievancePolicyAnswer.grievance_id == grievance_id
    ).all()
    return {row.field_key: row.value for row in rows}


def missing_fields(db, grievance, rules=None) -> list:
    if grievance.status in CLOSED_STATUSES or not grievance.category_code:
        return []
    rules = load_rules(db) if rules is None else rules
    fields = rules.get(grievance.category_code.upper(), {}).get("fields", [])
    if not fields:
        return []
    answered = answers_for(db, grievance.id)
    return [f for f in fields if f.get("required", True) and f["key"] not in answered]


def _checksum(payload) -> str:
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _normalise_location_part(value: str) -> str:
    """Normalise a selected LGD location name for safe exact taluka matching."""
    return " ".join(str(value or "").casefold().strip().split())


def _local_rule_for_case(snapshot: dict, category_code: str, location: str | None):
    """Match a local rule against one comma-separated component of the stored address.

    The citizen wizard stores state, district, optional city, taluka, area and
    landmark in that order. Matching an individual component avoids requiring
    the entire address to equal the taluka name.
    """
    parts = {_normalise_location_part(part) for part in str(location or "").split(",")}
    code = str(category_code or "").upper()
    for item in snapshot.get("local_rules", []):
        taluka = _normalise_location_part(item.get("taluka"))
        if item.get("category_id", "").upper() == code and taluka and taluka in parts:
            return item
    return None


def _validate(db, payload) -> UpdateSpec:
    try:
        spec = UpdateSpec.model_validate(payload)
    except ValidationError as exc:
        problems = "; ".join(
            f"{'.'.join(str(p) for p in e['loc']) or 'update'}: {e['msg']}" for e in exc.errors()[:5]
        )
        raise UpdateRejected(f"The update is not valid. {problems}") from exc

    current = active_version(db)
    if spec.version <= current:
        raise UpdateRejected(
            f"Version {spec.version} is not newer than the active version {current}, "
            "and its content differs from what was applied.", 409,
        )
    attempted = {
        row.version for row in db.query(PolicyUpdate).filter(PolicyUpdate.status == "rejected").all()
    }
    skipped = [v for v in range(current + 1, spec.version) if v not in attempted]
    if skipped:
        raise UpdateRejected(f"Apply version {skipped[0]} before version {spec.version}.", 409)

    departments = {d.department_code for d in db.query(Department).all()}
    new_codes = [d.department_code for d in spec.departments]
    if len(new_codes) != len(set(new_codes)):
        raise UpdateRejected("The update defines the same department twice.")
    categories = {c.category_code.upper() for c in db.query(GrievanceCategory).all()}
    rules = load_rules(db)
    seen_categories = set()
    for change in spec.changes:
        code = change.category_code.upper()
        if code not in categories:
            raise UpdateRejected(f"Unknown category code '{change.category_code}'.")
        if code in seen_categories:
            raise UpdateRejected(f"Category {code} is changed twice in one update.")
        seen_categories.add(code)
        if change.department_code and change.department_code not in departments | set(new_codes):
            raise UpdateRejected(f"Unknown department code '{change.department_code}'.")
        if not (change.department_code or change.sla_days or change.add_fields):
            raise UpdateRejected(f"The change for {code} does not change anything.")
        keys = [f["key"] for f in rules.get(code, {}).get("fields", [])]
        for field in change.add_fields:
            if field.key in keys:
                raise UpdateRejected(f"Category {code} already has a question '{field.key}'.")
            keys.append(field.key)
    return spec


def _apply_to_open_cases(db, spec: UpdateSpec) -> list:
    """Move open cases to the new rules, keeping their ID, history and answers."""
    rules = load_rules(db)
    results = []
    for change in spec.changes:
        category = db.query(GrievanceCategory).filter(
            GrievanceCategory.category_code == change.category_code.upper()
        ).first()
        policy = effective_policy(db, category)
        cases = (
            db.query(Grievance)
            .filter(Grievance.category_code == category.category_code,
                    Grievance.status.notin_(CLOSED_STATUSES))
            .with_for_update()
            .all()
        )
        for case in cases:
            before = {"department_id": case.department_id, "sla_due_at": case.sla_due_at}
            # Count from the original submission, never from the time of the update.
            if change.sla_days:
                case.sla_days_snapshot = policy["sla_days"]
                case.sla_due_at = _utc(case.created_at) + timedelta(days=policy["sla_days"])

            resolution = db.query(Resolution).filter(Resolution.grievance_id == case.id).first()
            work_started = bool(resolution and (resolution.citizen_rework_count or resolution.status != "assigned"))
            moved = (
                bool(change.department_code)
                and case.status in REASSIGNABLE_STATUSES
                and not work_started
                and case.department_id is not None
                and case.department_id != policy["department_id"]
            )
            if moved:
                case.department_id = policy["department_id"]
                case.assigned_officer_id = None
                case.status = "submitted"
                if resolution:
                    db.delete(resolution)

            db.flush()
            upsert_work_order(db, case, spec.version)
            missing = missing_fields(db, case, rules)
            case.review_history = (list(case.review_history or []) + [{
                "action": "policy_updated",
                "occurred_at": datetime.now(timezone.utc).isoformat(),
                "metadata": {
                    "policy_version": spec.version,
                    "previous_department_id": before["department_id"],
                    "department_id": case.department_id,
                    "previous_sla_due_at": _utc(before["sla_due_at"]).isoformat() if before["sla_due_at"] else None,
                    "sla_due_at": _utc(case.sla_due_at).isoformat() if case.sla_due_at else None,
                },
            }])[-100:]

            message = f"The rules for grievance #{case.id} changed (version {spec.version})."
            if missing:
                message += " Please add: " + ", ".join(f["label"] for f in missing) + "."
            db.add(Notification(user_id=case.citizen_id, grievance_id=case.id, type="status",
                                title="Grievance rules updated", message=message[:1000]))
            if moved:
                for (user_id,) in db.query(DepartmentAdmin.user_id).filter(
                    DepartmentAdmin.department_id == case.department_id
                ).all():
                    db.add(Notification(user_id=user_id, grievance_id=case.id, type="assignment",
                                        title="Grievance moved to your department",
                                        message=f"Grievance #{case.id} is now handled by your department."))
            results.append({
                "grievance_id": case.id,
                "status": case.status,
                "department": policy["department_name"] if case.department_id == policy["department_id"] else None,
                "department_id": case.department_id,
                "reassigned": moved,
                "sla_due_at": _utc(case.sla_due_at).isoformat() if case.sla_due_at else None,
                "missing_questions": [f["label"] for f in missing],
            })
    return results


@trace_operation(
    "live-policy.apply-update",
    input_builder=lambda db, payload, user_id=None: {
        "version": payload.get("version") if isinstance(payload, dict) and isinstance(payload.get("version"), int) else None,
        "change_count": len(payload.get("changes", [])) if isinstance(payload, dict) and isinstance(payload.get("changes"), list) else 0,
        "department_count": len(payload.get("departments", [])) if isinstance(payload, dict) and isinstance(payload.get("departments"), list) else 0,
    },
    metadata={"feature": "live_policy"},
)
def apply_update(db, payload, user_id: int | None) -> dict:
    """Apply one update atomically. A bad update leaves the previous rules active."""
    checksum = _checksum(payload)
    version = payload.get("version") if isinstance(payload, dict) else None
    already = db.query(PolicyUpdate).filter(
        PolicyUpdate.status == "applied", PolicyUpdate.checksum == checksum
    ).first()
    if already:
        return {"status": "already_applied", "version": already.version,
                "active_version": active_version(db), "cases": []}
    try:
        spec = _validate(db, payload)
        existing = {d.department_code for d in db.query(Department).all()}
        for department in spec.departments:
            if department.department_code not in existing:
                db.add(Department(department_code=department.department_code,
                                  name=department.name, is_active=True, is_real_contact=False))
        db.add(PolicyUpdate(version=spec.version, status="applied", checksum=checksum,
                            payload=spec.model_dump(), applied_by_user_id=user_id))
        db.flush()
        cases = _apply_to_open_cases(db, spec)
        db.commit()
        return {"status": "applied", "version": spec.version,
                "active_version": spec.version, "cases": cases}
    except Exception as exc:
        db.rollback()
        if isinstance(exc, UpdateRejected):
            rejected = exc
        elif isinstance(exc, IntegrityError):
            raise UpdateRejected(
                "Another change was saved at the same time. Reload and try again.", 409
            ) from exc
        else:
            raise
        if isinstance(version, int) and not isinstance(version, bool) and 1 < version < 10**6:
            db.add(PolicyUpdate(version=version, status="rejected", checksum=checksum,
                                payload=payload, error=rejected.message, applied_by_user_id=user_id))
            db.commit()
        raise rejected



@trace_operation(
    "live-policy.csv-snapshot-activation",
    input_builder=lambda db, snapshot, user_id=None: {
        "version": snapshot.get("version") if isinstance(snapshot, dict) and isinstance(snapshot.get("version"), int) else None,
        "department_count": len(snapshot.get("departments", [])) if isinstance(snapshot.get("departments"), list) else 0,
        "category_count": len(snapshot.get("categories", [])) if isinstance(snapshot.get("categories"), list) else 0,
        "local_rule_count": len(snapshot.get("local_rules", [])) if isinstance(snapshot.get("local_rules"), list) else 0,
    },
    metadata={"feature": "live_policy", "activation_mode": "atomic_csv_snapshot"},
)
def apply_csv_snapshot(db, snapshot: dict, user_id: int | None) -> dict:
    """Apply a fully validated CSV policy snapshot as one atomic transaction."""
    checksum = _checksum(snapshot)
    version = snapshot.get("version")
    already = db.query(PolicyUpdate).filter(
        PolicyUpdate.status == "applied", PolicyUpdate.checksum == checksum
    ).first()
    if already:
        return {"status": "already_applied", "version": already.version,
                "active_version": active_version(db), "cases": []}
    try:
        current = active_version(db)
        if version != current + 1 or version not in {2, 3, 4}:
            raise UpdateRejected(f"V{version} cannot be activated while V{current} is active.", 409)

        departments = {d.department_code: d for d in db.query(Department).with_for_update().all()}
        for item in snapshot["departments"]:
            code = item["department_id"]
            department = departments.get(code)
            if department is None:
                department = Department(department_code=code, name=item["department_name"])
                db.add(department)
                departments[code] = department
            department.name = item["department_name"]
            department.description = item.get("service_scope") or None
            department.jurisdiction_type = item.get("jurisdiction_type") or None
            department.jurisdiction_mapping = item.get("jurisdiction_mapping") or None
            department.contact_email_demo = item.get("contact_email_demo") or None
            department.contact_channel = item.get("contact_channel") or None
            department.mock_webhook_id = item.get("mock_webhook_id") or None
            department.is_real_contact = False
            department.notes = item.get("notes") or None
            department.is_active = True
        db.flush()

        department_ids = {d.department_code: d.id for d in departments.values()}
        categories = {
            c.category_code.upper(): c
            for c in db.query(GrievanceCategory).with_for_update().all()
        }
        snapshot_codes = set()
        for item in snapshot["categories"]:
            code = item["category_id"].upper()
            snapshot_codes.add(code)
            department_code = item["responsible_department_id"]
            category = categories.get(code)
            if category is None:
                category = GrievanceCategory(category_code=code, category=item["category"],
                    subcategory=item["subcategory"], responsible_department_id=department_ids[department_code],
                    responsible_department=item["responsible_department"], sla_days=int(item["sla_days"]),
                    default_priority=item["default_priority"])
                db.add(category)
                categories[code] = category
            category.category = item["category"]
            category.subcategory = item["subcategory"]
            category.responsible_department_id = department_ids[department_code]
            category.responsible_department = item["responsible_department"]
            category.default_assignee = item.get("default_assignee") or None
            category.sla_days = int(item["sla_days"])
            category.sensitive = item["sensitive"].lower() == "true"
            category.identity_hiding = item["identity_hiding"].lower() == "true"
            category.default_priority = item["default_priority"]
            category.auto_resolution_allowed = item["auto_resolution_allowed"].lower() == "true"
            category.policy_note = item.get("policy_note") or None
        db.flush()

        db.add(PolicyUpdate(version=version, status="applied", checksum=checksum,
                            payload=snapshot, applied_by_user_id=user_id))
        db.flush()

        # Re-evaluate every open grievance from its original submission timestamp.
        cases_out = []
        cases = db.query(Grievance).filter(
            Grievance.status.notin_(CLOSED_STATUSES),
            Grievance.category_code.in_(snapshot_codes),
        ).with_for_update().all()
        for case in cases:
            category = categories[case.category_code.upper()]
            local = _local_rule_for_case(snapshot, case.category_code, case.location)
            previous_department_id = case.department_id
            previous_due_at = case.sla_due_at
            target_department_id = (
                department_ids[local["department_id"]] if local else category.responsible_department_id
            )
            effective_sla = int(local["sla_days"]) if local else category.sla_days
            resolution = db.query(Resolution).filter(Resolution.grievance_id == case.id).first()
            work_started = bool(resolution and (
                resolution.citizen_rework_count or resolution.status != "assigned"
            ))
            moved = (
                case.status in REASSIGNABLE_STATUSES and not work_started
                and case.department_id != target_department_id
            )
            if moved:
                case.department_id = target_department_id
                case.assigned_officer_id = None
                case.status = "submitted"
                if resolution:
                    db.delete(resolution)

            case.sla_days_snapshot = effective_sla
            # Preserve an in-flight escalation timer (or terminal human-review
            # state) when a newer policy snapshot is activated.
            latest_escalation = db.query(GrievanceEscalation).filter(
                GrievanceEscalation.grievance_id == case.id
            ).order_by(GrievanceEscalation.id.desc()).with_for_update().first()
            if latest_escalation is not None:
                case.sla_due_at = latest_escalation.next_deadline
                if latest_escalation.to_level == "human_intervention":
                    case.requires_human_review = True
                    case.review_stage = "queued"
                    case.status = "pending_review"
            elif case.created_at:
                case.sla_due_at = _utc(case.created_at) + timedelta(days=effective_sla)
            protected = bool(category.sensitive or category.identity_hiding or
                             not category.auto_resolution_allowed)
            case.is_sensitive = bool(case.is_sensitive or category.sensitive)
            case.identity_hiding = bool(case.identity_hiding or category.identity_hiding)
            case.requires_human_review = bool(case.requires_human_review or protected or (local and local["require_review"].lower() == "true"))

            db.flush()
            upsert_work_order(db, case, version)
            rules = load_rules(db)
            missing = missing_fields(db, case, rules)
            case.review_history = list(case.review_history or []) + [{
                "action": "policy_updated",
                "occurred_at": datetime.now(timezone.utc).isoformat(),
                "metadata": {
                    "policy_version": version,
                    "previous_department_id": previous_department_id,
                    "department_id": case.department_id,
                    "previous_sla_due_at": _utc(previous_due_at).isoformat() if previous_due_at else None,
                    "sla_due_at": _utc(case.sla_due_at).isoformat() if case.sla_due_at else None,
                },
            }]
            message = f"The rules for grievance #{case.id} changed (version {version})."
            if missing:
                message += " Please add: " + ", ".join(f["label"] for f in missing) + "."
            db.add(Notification(user_id=case.citizen_id, grievance_id=case.id, type="status",
                                title="Grievance rules updated", message=message[:1000]))
            if moved:
                for (user_id_for_notice,) in db.query(DepartmentAdmin.user_id).filter(
                    DepartmentAdmin.department_id == case.department_id
                ).all():
                    db.add(Notification(user_id=user_id_for_notice, grievance_id=case.id,
                        type="assignment", title="Grievance moved to your department",
                        message=f"Grievance #{case.id} is now handled by your department."))
            cases_out.append({"grievance_id": case.id, "reassigned": moved,
                "department_id": case.department_id,
                "sla_due_at": _utc(case.sla_due_at).isoformat() if case.sla_due_at else None,
                "missing_questions": [f["label"] for f in missing]})

        db.commit()
        return {"status": "applied", "version": version, "active_version": version,
                "counts": {"departments": len(snapshot["departments"]),
                           "fields": len(snapshot["fields"]),
                           "categories": len(snapshot["categories"]),
                           "local_rules": len(snapshot["local_rules"])},
                "cases": cases_out}
    except Exception as exc:
        db.rollback()
        if isinstance(exc, UpdateRejected):
            raise
        if isinstance(exc, IntegrityError):
            raise UpdateRejected(
                "Another policy change was saved at the same time. Reload and try again.", 409
            ) from exc
        raise
