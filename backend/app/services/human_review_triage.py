"""Transparent, deterministic triage scoring for the System Admin human-review queue.

The score is an operational ordering aid, not a probability or automated decision.
Privacy/sensitivity is deliberately reported separately from urgency.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone


PRIORITY_BASE = {
    "low": 8,
    "medium": 15,
    "high": 23,
    "urgent": 30,
    "critical": 30,
}

PRIORITY_BANDS = (
    (85, "P0", "Critical", "critical"),
    (70, "P1", "Urgent", "urgent"),
    (50, "P2", "High", "high"),
    (25, "P3", "Normal", "medium"),
    (0, "P4", "Low", "low"),
)

IMMEDIATE_HARM_TERMS = (
    "life threatening", "life-threatening", "immediate danger", "risk to life",
    "electrocution", "live wire", "gas leak", "building collapse",
    "structural collapse", "road collapse", "fire hazard", "trapped",
    "severe injury", "fatal", "poisoning", "contaminated drinking water",
    "water contamination", "sewage mixing in drinking water",
)

PUBLIC_SAFETY_FLAGS = {"PUBLIC_SAFETY_RISK"}
SENSITIVITY_FLAGS = {
    "SENSITIVE_CATEGORY",
    "SENSITIVE_CONTENT_DETECTED",
    "IDENTITY_PROTECTION_REQUIRED",
}


def _utc(value):
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _text(value):
    return str(value or "").strip().lower()


def _priority(value):
    normalized = _text(value)
    return "urgent" if normalized == "critical" else normalized if normalized in PRIORITY_BASE else "medium"


def _flags(review_data):
    raw = review_data.get("policy_flags", []) if isinstance(review_data, dict) else []
    if not isinstance(raw, list):
        return set()
    return {str(flag).strip().upper() for flag in raw if isinstance(flag, str)}


def _related_report_count(review_data):
    if not isinstance(review_data, dict):
        return 0
    counts = []
    similar = review_data.get("similar_grievances")
    if isinstance(similar, list):
        counts.append(sum(
            1 for item in similar
            if isinstance(item, dict) and item.get("verified_real_source") is True
        ))
    candidates = review_data.get("duplicate_candidates")
    if isinstance(candidates, list):
        counts.append(sum(
            1 for item in candidates
            if isinstance(item, dict)
            and str(item.get("link_status") or item.get("status") or "").lower() in {"confirmed", "accepted"}
        ))
    clustering = review_data.get("incident_clustering")
    if isinstance(clustering, dict):
        for key in ("related_grievance_count", "linked_grievance_count", "match_count"):
            value = clustering.get(key)
            if isinstance(value, (int, float)) and value >= 0:
                counts.append(int(value))
                break
    return max(counts, default=0)


def score_human_review_item(grievance, category=None, now=None):
    """Return an explainable 0-100 triage score and separate privacy/SLA signals."""
    now = _utc(now or datetime.now(timezone.utc))
    created_at = _utc(getattr(grievance, "created_at", None))
    review_data = getattr(grievance, "ai_review_data", None)
    review_data = review_data if isinstance(review_data, dict) else {}
    flags = _flags(review_data)

    title = _text(getattr(grievance, "title", ""))
    description = _text(getattr(grievance, "description", ""))
    content = f"{title} {description}"
    category_priority = _priority(getattr(category, "default_priority", None))
    recorded_priority = _priority(getattr(grievance, "priority", None))
    priority = max(
        (recorded_priority, category_priority),
        key=lambda value: list(PRIORITY_BASE).index(value),
    )

    # Severity: recorded/category priority plus verified policy/intake hazard signals.
    severity = PRIORITY_BASE[priority]
    reasons = []
    immediate_harm = any(term in content for term in IMMEDIATE_HARM_TERMS)
    public_safety_flag = bool(flags & PUBLIC_SAFETY_FLAGS)
    if immediate_harm:
        severity = max(severity, 35)
        reasons.append("Possible immediate threat to health or physical safety")
    elif public_safety_flag:
        severity = max(severity, 30)
        reasons.append("Policy agent flagged a possible public-safety hazard")
    if "MULTI_DEPARTMENT_ISSUE" in flags:
        severity = min(35, severity + 5)
        reasons.append("May require coordination across multiple departments")

    # Vulnerability is an impact signal, not a judgement about the complainant.
    vulnerability = 0
    vulnerable_groups = []
    if any(term in content for term in ("child", "children", "minor", "school", "anganwadi", "infant")):
        vulnerability = 15
        vulnerable_groups.append("Children")
    if any(term in content for term in ("elderly", "senior citizen", "old age", "disability", "disabled", "wheelchair", "hospital", "patient")):
        vulnerability = min(15, vulnerability + 10)
        vulnerable_groups.append("Elderly / disability / health")
    if vulnerability:
        reasons.append("Potential impact on vulnerable people: " + ", ".join(vulnerable_groups))

    # SLA pressure. Use the submission snapshot when available; otherwise the
    # official category SLA is used without changing the stored grievance.
    sla_days = getattr(grievance, "sla_days_snapshot", None) or getattr(category, "sla_days", None)
    sla_due_at = _utc(getattr(grievance, "sla_due_at", None))
    if sla_due_at is None and created_at and sla_days:
        try:
            sla_due_at = created_at + timedelta(days=max(1, int(sla_days)))
        except (TypeError, ValueError):
            sla_due_at = None

    remaining_hours = None
    sla_score = 0
    sla_state = "unavailable"
    if sla_due_at:
        remaining_hours = (sla_due_at - now).total_seconds() / 3600
        if remaining_hours < 0:
            sla_score, sla_state = 25, "breached"
            reasons.append("The grievance resolution SLA has already been breached")
        elif remaining_hours <= 24:
            sla_score, sla_state = 25, "due_within_24h"
            reasons.append("The grievance resolution SLA is due within 24 hours")
        elif remaining_hours <= 72:
            sla_score, sla_state = 18, "due_within_72h"
            reasons.append("The grievance resolution SLA is due within 72 hours")
        elif remaining_hours <= 168:
            sla_score, sla_state = 10, "due_within_7d"
            reasons.append("The grievance resolution SLA is due within seven days")
        else:
            sla_state = "on_track"
        if created_at and sla_days:
            try:
                duration_hours = max(1.0, float(sla_days) * 24)
                elapsed_ratio = max(0.0, (now - created_at).total_seconds() / duration_hours)
                if elapsed_ratio >= 0.8 and sla_score < 25:
                    sla_score = min(25, sla_score + 7)
                    reasons.append("At least 80% of the allowed resolution SLA has elapsed")
            except (TypeError, ValueError):
                pass

    # Repeated reports indicate wider impact, but only verified/recorded matches
    # supplied in the AI evidence are counted. This does not expose other citizens.
    related_reports = _related_report_count(review_data)
    recurrence = min(10, related_reports * 2)
    if related_reports:
        reasons.append(f"{related_reports} verified or confirmed related report(s) are recorded")

    # Ageing is capped so an old routine case cannot outrank a credible safety case.
    review_age_hours = max(0.0, (now - created_at).total_seconds() / 3600) if created_at else None
    age_score = 0
    if review_age_hours is not None:
        if review_age_hours >= 72:
            age_score = 15
            reasons.append("Waiting in the review queue for at least 72 hours")
        elif review_age_hours >= 48:
            age_score = 12
            reasons.append("Waiting in the review queue for at least 48 hours")
        elif review_age_hours >= 24:
            age_score = 8
            reasons.append("Waiting in the review queue for at least 24 hours")
        elif review_age_hours >= 8:
            age_score = 4

    # Confidence affects review complexity, not urgency. It is visible to reviewers
    # but does not turn an uncertain classification into an emergency by itself.
    confidence = review_data.get("confidence")
    try:
        confidence = float(confidence) if confidence is not None else None
        if confidence is not None and not 0 <= confidence <= 1:
            confidence = None
    except (TypeError, ValueError):
        confidence = None
    if "LOW_OR_INVALID_CONFIDENCE" in flags or (confidence is not None and confidence < 0.55):
        reasons.append("AI classification confidence is low; verify category and evidence")
    if "CATEGORY_NOT_VERIFIED" in flags or not getattr(grievance, "category_code", None):
        reasons.append("Official category needs verification")

    score = min(100, severity + vulnerability + sla_score + recurrence + age_score)
    band_code, band_label, recommended_priority_label, recommended_priority = next(
        band for band in PRIORITY_BANDS if score >= band[0]
    )

    sensitive = bool(
        getattr(grievance, "is_sensitive", False)
        or getattr(grievance, "identity_hiding", False)
        or flags & SENSITIVITY_FLAGS
    )
    identity_protected = bool(
        getattr(grievance, "identity_hiding", False)
        or "IDENTITY_PROTECTION_REQUIRED" in flags
    )

    review_due_at = created_at + timedelta(hours=24) if created_at else None
    review_overdue = bool(review_due_at and now > review_due_at)

    if sensitive:
        handling_reasons = []
        if getattr(grievance, "is_sensitive", False) or "SENSITIVE_CATEGORY" in flags:
            handling_reasons.append("Sensitive category/content")
        if identity_protected:
            handling_reasons.append("Identity protection required")
    else:
        handling_reasons = []

    return {
        "triage_score": int(score),
        "triage_band": band_code,
        "triage_label": band_label,
        "recommended_priority": recommended_priority,
        "recommended_priority_label": recommended_priority_label,
        "score_breakdown": {
            "severity": int(severity),
            "vulnerable_impact": int(vulnerability),
            "sla_pressure": int(sla_score),
            "related_reports": int(recurrence),
            "queue_age": int(age_score),
        },
        "priority_reasons": reasons,
        "sensitivity_level": "protected" if sensitive else "standard",
        "identity_protection_required": identity_protected,
        "handling_reasons": handling_reasons,
        "review_age_hours": round(review_age_hours, 1) if review_age_hours is not None else None,
        "review_due_at": review_due_at.isoformat() if review_due_at else None,
        "review_overdue": review_overdue,
        "sla_due_at": sla_due_at.isoformat() if sla_due_at else None,
        "sla_remaining_hours": round(remaining_hours, 1) if remaining_hours is not None else None,
        "sla_state": sla_state,
        "sla_days": int(sla_days) if sla_days else None,
        "related_reports_count": related_reports,
        "vulnerable_groups": vulnerable_groups,
        "ai_confidence": round(confidence, 4) if confidence is not None else None,
        "review_reasons": [
            str(review_data.get("human_review_reason") or "").strip()
        ] if str(review_data.get("human_review_reason") or "").strip() else [],
    }
