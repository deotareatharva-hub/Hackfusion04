"""Transparent, dynamically calculated incident triage scoring.

The score is recalculated from current linked reports whenever the incident
feed is requested. It is a triage aid, not an automatic safety determination.
"""

from __future__ import annotations

from typing import Any


SAFETY_PHRASES = (
    "live wire",
    "exposed wire",
    "electric shock",
    "electrocution",
    "sparking wire",
    "gas leak",
    "fire outbreak",
    "building collapse",
    "bridge collapse",
    "contaminated water",
    "water contamination",
    "sewage overflow",
    "open manhole",
    "दूषित पानी",
    "बिजली का तार",
    "गैस रिसाव",
    "आग लग",
    "इमारत ढह",
    "दूषित पाणी",
    "उघडी विद्युत तार",
    "गॅस गळती",
    "आग लाग",
    "इमारत कोसळ",
)


def detect_safety_signal(texts: list[str]) -> str | None:
    """Return the matched safety phrase; no signal is inferred from volume."""
    combined = " ".join((value or "").lower() for value in texts)
    return next((phrase for phrase in SAFETY_PHRASES if phrase in combined), None)


def calculate_incident_impact(
    *,
    affected_citizens: int,
    reports_last_6h: int,
    max_geographic_spread_m: float,
    distinct_locations: int,
    service_priority: str | None,
    overdue_reports: int,
    due_soon_reports: int,
    oldest_open_hours: float,
    evidence_reports: int,
    safety_signal: str | None = None,
) -> dict[str, Any]:
    """Calculate an explainable 0-100 incident score and priority band."""
    citizens = max(0, int(affected_citizens))
    recent = max(0, int(reports_last_6h))
    overdue = max(0, int(overdue_reports))
    due_soon = max(0, int(due_soon_reports))
    evidence = max(0, int(evidence_reports))
    spread = max(0.0, float(max_geographic_spread_m or 0))
    locations = max(0, int(distinct_locations))
    age_hours = max(0.0, float(oldest_open_hours or 0))

    people_score = min(30, citizens * 3)
    growth_score = min(20, recent * 4)
    if spread > 0:
        geography_score = min(15, round(spread / 1000 * 15))
    else:
        geography_score = min(15, max(0, locations - 1) * 5)

    priority = (service_priority or "medium").strip().lower()
    service_score = {
        "critical": 20,
        "emergency": 20,
        "urgent": 20,
        "high": 18,
        "medium": 12,
        "low": 5,
    }.get(priority, 10)

    if overdue:
        sla_score = min(10, 6 + min(overdue, 4))
    elif due_soon:
        sla_score = min(10, 4 + min(due_soon, 6))
    elif age_hours >= 72:
        sla_score = 5
    elif age_hours >= 24:
        sla_score = 3
    else:
        sla_score = 0

    evidence_score = min(5, round(evidence * 1.5))
    components = {
        "affected_citizens": people_score,
        "report_growth": growth_score,
        "geographic_spread": geography_score,
        "service_criticality": service_score,
        "sla_and_duration": sla_score,
        "evidence_availability": evidence_score,
    }
    score = min(100, sum(components.values()))

    # Specific public-safety signals must not be diluted by low report volume.
    if safety_signal:
        band = "critical"
        reason = f"Safety signal detected: {safety_signal}"
    elif score >= 85:
        band, reason = "critical", "Combined impact score is in the critical range."
    elif score >= 65:
        band, reason = "high", "Combined impact score is in the high range."
    elif score >= 35:
        band, reason = "medium", "Combined impact score is in the medium range."
    else:
        band, reason = "low", "Current combined impact score is in the low range."

    reasons = [reason]
    reasons.append(f"Service criticality baseline: {priority}.")
    if citizens:
        reasons.append(f"{citizens} distinct affected citizen(s).")
    if recent:
        reasons.append(f"{recent} report(s) received in the last 6 hours.")
    if spread:
        reasons.append(f"Reports span up to {round(spread)} metres from the incident centre.")
    elif locations > 1:
        reasons.append(f"Reports mention {locations} distinct locations.")
    if evidence:
        reasons.append(f"{evidence} linked report(s) include uploaded evidence.")
    if overdue:
        reasons.append(f"{overdue} linked report(s) have breached their SLA.")
    elif due_soon:
        reasons.append(f"{due_soon} linked report(s) are due within 24 hours.")

    return {
        "score": score,
        "priority": band,
        "safety_signal": safety_signal,
        "reason": reason,
        "reasons": reasons,
        "components": components,
    }
