"""Strict validation for complete CSV policy snapshots (V2–V4).

This module is deliberately side-effect free: it parses and validates all four
configuration files before any database mutation is allowed.
"""
import csv
import io
from typing import Any

REQUIRED_FILES = {
    "department_directory.csv": {
        "department_id", "department_name", "service_scope", "jurisdiction_type",
        "jurisdiction_mapping", "contact_email_demo", "contact_channel",
        "mock_webhook_id", "is_real_contact", "notes",
    },
    "fields.csv": {"field_id", "prompt", "type", "constraint"},
    "grievance_category_master.csv": {
        "category_id", "category", "subcategory", "responsible_department_id",
        "responsible_department", "default_assignee", "sla_days", "sensitive",
        "identity_hiding", "default_priority", "auto_resolution_allowed",
        "policy_note", "required_fields",
    },
    "local_rules.csv": {
        "category_id", "taluka", "department_id", "sla_days", "require_review",
    },
}
ALLOWED_FIELD_TYPES = {"text", "integer", "boolean", "enum"}
TRUE_FALSE = {"true", "false"}


class CsvPolicyValidationError(ValueError):
    def __init__(self, errors: list[dict[str, Any]]):
        self.errors = errors
        super().__init__("CSV policy validation failed")


def _parse_csv(filename: str, raw: bytes, errors: list) -> list[dict]:
    try:
        decoded = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        errors.append({"file": filename, "row": 1, "message": "File must be UTF-8 encoded."})
        return []
    try:
        reader = csv.DictReader(io.StringIO(decoded, newline=""))
        raw_headers = reader.fieldnames or []
        normalized_headers = [(header or "").strip() for header in raw_headers]
        if len(normalized_headers) != len(set(normalized_headers)):
            errors.append({"file": filename, "row": 1, "message": "Column names must be unique; duplicate header found."})
            return []
        reader.fieldnames = normalized_headers
        headers = set(normalized_headers)
        missing = sorted(REQUIRED_FILES[filename] - headers)
        if missing:
            errors.append({"file": filename, "row": 1, "message": "Missing columns: " + ", ".join(missing)})
            return []
        rows = []
        for line, row in enumerate(reader, start=2):
            if None in row:
                errors.append({"file": filename, "row": line, "message": "This row contains more values than the header defines."})
                continue
            normalized = {(key or "").strip(): (value or "").strip() for key, value in row.items()}
            if not any(normalized.values()):
                continue
            rows.append(normalized)
        return rows
    except csv.Error as exc:
        errors.append({"file": filename, "row": 1, "message": f"Malformed CSV: {exc}"})
        return []


def _unique(rows, key, filename, errors, composite=False):
    seen = set()
    for row_no, row in enumerate(rows, start=2):
        key_value = row.get(key, "")
        taluka_value = row.get("taluka", "") if composite else None
        value = (key_value, taluka_value) if composite else key_value
        if not key_value or (composite and not taluka_value):
            errors.append({"file": filename, "row": row_no,
                           "message": f"{key} and taluka must not be empty." if composite else f"{key} must not be empty."})
        if value in seen:
            errors.append({"file": filename, "row": row_no, "message": f"Duplicate key: {value}."})
        seen.add(value)


def _bool(value, filename, row, column, errors):
    if value.lower() not in TRUE_FALSE:
        errors.append({"file": filename, "row": row, "message": f"{column} must be True or False."})
        return False
    return value.lower() == "true"


def _positive_int(value, filename, row, column, errors, maximum=365):
    try:
        number = int(value)
        if str(number) != value or not 1 <= number <= maximum:
            raise ValueError
        return number
    except (TypeError, ValueError):
        errors.append({"file": filename, "row": row, "message": f"{column} must be a whole number from 1 to {maximum}."})
        return None


def validate_policy_csv_files(files: dict[str, bytes], version: int) -> dict:
    """Return a normalized snapshot or raise with safe file/row validation errors."""
    errors: list[dict] = []
    expected = set(REQUIRED_FILES)
    supplied = set(files)
    for missing in sorted(expected - supplied):
        errors.append({"file": missing, "row": 0, "message": "Required configuration file was not supplied."})
    for unexpected in sorted(supplied - expected):
        message = ("Test data is not imported. Remove policy_cases.csv from the selection."
                   if unexpected.lower() == "policy_cases.csv"
                   else "Unexpected file. Select only the four configuration CSV files.")
        errors.append({"file": unexpected, "row": 0, "message": message})
    if errors:
        raise CsvPolicyValidationError(errors)

    tables = {name: _parse_csv(name, files[name], errors) for name in REQUIRED_FILES}
    departments = tables["department_directory.csv"]
    fields = tables["fields.csv"]
    categories = tables["grievance_category_master.csv"]
    local_rules = tables["local_rules.csv"]

    _unique(departments, "department_id", "department_directory.csv", errors)
    _unique(fields, "field_id", "fields.csv", errors)
    _unique(categories, "category_id", "grievance_category_master.csv", errors)
    _unique(local_rules, "category_id", "local_rules.csv", errors, composite=True)

    department_ids = {r.get("department_id", "") for r in departments}
    category_ids = {r.get("category_id", "") for r in categories}
    field_ids = {r.get("field_id", "") for r in fields}

    for i, row in enumerate(departments, start=2):
        for column in ("department_name", "service_scope", "jurisdiction_type", "jurisdiction_mapping"):
            if not row.get(column, "").strip():
                errors.append({"file": "department_directory.csv", "row": i,
                               "message": f"{column} must not be empty."})
        _bool(row.get("is_real_contact", ""), "department_directory.csv", i, "is_real_contact", errors)
        if row.get("is_real_contact", "").lower() == "true":
            errors.append({"file": "department_directory.csv", "row": i,
                           "message": "Real contacts are not allowed in the synthetic demo policy."})

    for i, row in enumerate(fields, start=2):
        if not row.get("prompt", ""):
            errors.append({"file": "fields.csv", "row": i, "message": "prompt must not be empty."})
        kind = row.get("type", "").lower()
        if kind not in ALLOWED_FIELD_TYPES:
            errors.append({"file": "fields.csv", "row": i,
                           "message": "type must be text, integer, boolean or enum."})
        constraint = row.get("constraint", "")
        if kind == "enum":
            choices = [x.strip() for x in constraint.split("|") if x.strip()]
            if not choices:
                errors.append({"file": "fields.csv", "row": i, "message": "enum fields require pipe-separated choices."})
            elif len(choices) != len(set(choices)):
                errors.append({"file": "fields.csv", "row": i, "message": "enum choices must be unique."})
        if kind == "integer" and constraint:
            try:
                bounds = constraint.split("..", 1)
                if len(bounds) != 2 or not all(part.strip() for part in bounds):
                    raise ValueError
                low, high = [int(x) for x in bounds]
                if low > high:
                    raise ValueError
            except ValueError:
                errors.append({"file": "fields.csv", "row": i,
                               "message": "integer constraint must use min..max whole-number bounds."})

    for i, row in enumerate(categories, start=2):
        for column in ("category", "subcategory", "responsible_department_id", "responsible_department"):
            if not row.get(column, "").strip():
                errors.append({"file": "grievance_category_master.csv", "row": i,
                               "message": f"{column} must not be empty."})
        if row.get("responsible_department_id") not in department_ids:
            errors.append({"file": "grievance_category_master.csv", "row": i,
                           "message": "responsible_department_id does not exist in department_directory.csv."})
        _positive_int(row.get("sla_days", ""), "grievance_category_master.csv", i, "sla_days", errors)
        sensitive = _bool(row.get("sensitive", ""), "grievance_category_master.csv", i, "sensitive", errors)
        hiding = _bool(row.get("identity_hiding", ""), "grievance_category_master.csv", i, "identity_hiding", errors)
        auto = _bool(row.get("auto_resolution_allowed", ""), "grievance_category_master.csv", i, "auto_resolution_allowed", errors)
        if (sensitive or hiding) and auto:
            errors.append({"file": "grievance_category_master.csv", "row": i,
                           "message": "Sensitive or identity-hidden categories cannot allow automatic resolution."})
        required = [x.strip() for x in row.get("required_fields", "").split("|") if x.strip()]
        if len(required) != len(set(required)):
            errors.append({"file": "grievance_category_master.csv", "row": i,
                           "message": "required_fields must not contain duplicate field IDs."})
        unknown = sorted(set(required) - field_ids)
        if unknown:
            errors.append({"file": "grievance_category_master.csv", "row": i,
                           "message": "Unknown required field IDs: " + ", ".join(unknown)})
        evidence = row.get("evidence_mode", "")
        if evidence and evidence not in {"before_after", "officer_note"}:
            errors.append({"file": "grievance_category_master.csv", "row": i,
                           "message": "evidence_mode must be before_after or officer_note."})
        escalation = row.get("escalation_hours", "")
        if escalation:
            try:
                parts = [int(x) for x in escalation.split("|")]
                if len(parts) != 2 or any(x <= 0 or x > 720 for x in parts):
                    raise ValueError
            except ValueError:
                errors.append({"file": "grievance_category_master.csv", "row": i,
                               "message": "escalation_hours must contain two positive hour values separated by |."})

    for i, row in enumerate(local_rules, start=2):
        if not row.get("taluka", "").strip():
            errors.append({"file": "local_rules.csv", "row": i, "message": "taluka must not be empty."})
        if row.get("category_id") not in category_ids:
            errors.append({"file": "local_rules.csv", "row": i, "message": "Unknown category_id."})
        if row.get("department_id") not in department_ids:
            errors.append({"file": "local_rules.csv", "row": i, "message": "Unknown department_id."})
        _positive_int(row.get("sla_days", ""), "local_rules.csv", i, "sla_days", errors)
        _bool(row.get("require_review", ""), "local_rules.csv", i, "require_review", errors)

    if errors:
        raise CsvPolicyValidationError(errors)

    return {
        "kind": "csv_policy_snapshot",
        "version": version,
        "departments": departments,
        "fields": fields,
        "categories": categories,
        "local_rules": local_rules,
    }
