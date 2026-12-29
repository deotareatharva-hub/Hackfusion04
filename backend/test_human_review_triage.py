from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from app.services.human_review_triage import score_human_review_item


def grievance(**overrides):
    values = {
        "id": 10,
        "title": "Streetlight not working",
        "description": "The streetlight near the bus stop is not working.",
        "priority": "medium",
        "category_code": "C001",
        "is_sensitive": False,
        "identity_hiding": False,
        "created_at": datetime(2026, 12, 29, 8, tzinfo=timezone.utc),
        "sla_days_snapshot": 7,
        "sla_due_at": datetime(2027, 1, 5, 8, tzinfo=timezone.utc),
        "ai_review_data": {},
    }
    values.update(overrides)
    return SimpleNamespace(**values)


def test_sensitivity_changes_handling_not_urgency_score():
    now = datetime(2026, 12, 29, 12, tzinfo=timezone.utc)
    standard = score_human_review_item(grievance(), now=now)
    protected = score_human_review_item(
        grievance(is_sensitive=True, identity_hiding=True), now=now
    )

    assert protected["triage_score"] == standard["triage_score"]
    assert protected["sensitivity_level"] == "protected"
    assert protected["identity_protection_required"] is True
    assert standard["sensitivity_level"] == "standard"


def test_public_safety_and_vulnerable_people_raise_priority():
    now = datetime(2026, 12, 29, 12, tzinfo=timezone.utc)
    item = grievance(
        title="Anganwadi drinking water contamination",
        description="Children at the Anganwadi may be drinking contaminated water.",
        sla_due_at=now + timedelta(hours=24),
        ai_review_data={"policy_flags": ["PUBLIC_SAFETY_RISK"]},
    )

    result = score_human_review_item(item, now=now)

    assert result["triage_score"] >= 70
    assert result["triage_band"] == "P1"
    assert result["vulnerable_groups"] == ["Children"]
    assert result["sla_state"] == "due_within_24h"


def test_breached_sla_adds_maximum_sla_pressure():
    now = datetime(2026, 12, 29, 12, tzinfo=timezone.utc)
    item = grievance(
        created_at=now - timedelta(days=8),
        sla_days_snapshot=7,
        sla_due_at=now - timedelta(hours=4),
    )

    result = score_human_review_item(item, now=now)

    assert result["sla_state"] == "breached"
    assert result["score_breakdown"]["sla_pressure"] == 25
    assert result["triage_score"] >= 40


def test_related_reports_and_queue_age_are_explainable_factors():
    now = datetime(2026, 12, 29, 12, tzinfo=timezone.utc)
    base = grievance(created_at=now - timedelta(hours=2))
    older_with_matches = grievance(
        created_at=now - timedelta(hours=80),
        ai_review_data={
            "similar_grievances": [
                {"verified_real_source": True},
                {"verified_real_source": True},
                {"verified_real_source": True},
            ],
            "human_review_reason": "Category needs verification.",
        },
    )

    base_result = score_human_review_item(base, now=now)
    result = score_human_review_item(older_with_matches, now=now)

    assert result["score_breakdown"]["queue_age"] == 15
    assert result["score_breakdown"]["related_reports"] == 6
    assert result["triage_score"] > base_result["triage_score"]
    assert result["review_overdue"] is True
