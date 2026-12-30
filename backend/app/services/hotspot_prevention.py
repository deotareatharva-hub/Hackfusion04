"""Explain recurring civic hotspots and suggest preventive inspections.

All insights are hypotheses derived from verified, privacy-eligible historical
records. They are not confirmed engineering diagnoses or automatic work orders.
"""
from collections import Counter

from app.models.department import Department
from app.services.predictive_intelligence import _load_history, detect_recurring_patterns


CAUSE_RULES = (
    (("water supply", "water pipeline", "water leakage", "water", "pipe"), {
        "cause": "Possible ageing, damaged or poorly maintained water infrastructure.",
        "actions": [
            "Inspect the local distribution pipeline and valves for leaks.",
            "Check pressure variation and repeat-break locations.",
            "Prepare a preventive repair or replacement plan if inspection confirms damage.",
        ],
    }),
    (("drainage", "sewer", "sewage", "drain", "waterlogging", "flood"), {
        "cause": "Possible blocked drains, inadequate drainage capacity or recurring runoff accumulation.",
        "actions": [
            "Inspect and desilt nearby drains before the next rainfall.",
            "Check drain capacity, slope and outfall obstruction.",
            "Schedule a post-rain inspection and record before/after evidence.",
        ],
    }),
    (("road", "pothole", "street", "footpath"), {
        "cause": "Possible recurring surface failure, poor drainage beneath the road or repeated heavy loading.",
        "actions": [
            "Survey the affected road stretch and map repeat-failure points.",
            "Check for water seepage and sub-base damage before patching.",
            "Plan durable repairs and a follow-up condition inspection.",
        ],
    }),
    (("streetlight", "electricity", "electrical", "light"), {
        "cause": "Possible recurring faults in lighting circuits, cabling or fixtures.",
        "actions": [
            "Inspect the lighting circuit, cabling, feeder and affected fixtures.",
            "Check for repeated fuse, voltage or weather-related faults.",
            "Schedule preventive electrical maintenance for the affected stretch.",
        ],
    }),
    (("garbage", "waste", "sanitation", "cleanliness"), {
        "cause": "Possible collection-frequency, route-coverage or local waste-disposal gaps.",
        "actions": [
            "Review collection route coverage and missed pickup records.",
            "Inspect whether bin capacity and pickup frequency match local demand.",
            "Schedule targeted cleanup and monitor the location for repeat accumulation.",
        ],
    }),
)


def explain_hotspot(pattern):
    category = str(pattern.get("category") or "").casefold()
    matched = next((rule for keywords, rule in CAUSE_RULES if any(k in category for k in keywords)), None)
    if matched is None:
        return {
            "possible_root_cause": "The available category and recurrence data do not identify a specific cause.",
            "root_cause_confidence": "insufficient_evidence",
            "preventive_actions": [
                "Conduct a site inspection and document the physical conditions.",
                "Compare repeat complaints with maintenance and inspection records.",
                "Confirm the underlying cause before scheduling permanent preventive work.",
            ],
        }
    return {
        "possible_root_cause": matched["cause"],
        "root_cause_confidence": "category_based_hypothesis",
        "preventive_actions": list(matched["actions"]),
    }


def get_hotspot_prevention_insights(db, department_id=None, today=None):
    history = _load_history(db)
    patterns = detect_recurring_patterns(history, today=today)
    departments = {row.department_code: row for row in db.query(Department).all()}
    results = []
    for pattern in patterns:
        department = departments.get(pattern.get("department_code"))
        if department_id is not None and (not department or department.id != department_id):
            continue
        item = dict(pattern)
        item.update(explain_hotspot(pattern))
        item["department_name"] = department.name if department else (pattern.get("department_code") or "Unassigned")
        item["recommended_review"] = "Department Admin review required; recommendations do not create work orders."
        results.append(item)
    return {
        "generated_from": "verified_real_historical_records",
        "privacy_filter": "sensitive_and_identity_hidden_records_excluded",
        "patterns_analyzed": len(results),
        "hotspots": results,
        "notice": "Root causes are hypotheses. Confirm them through field inspection before preventive work.",
    }
