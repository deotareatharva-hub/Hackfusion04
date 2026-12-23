import unittest
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace

from app.services.predictive_intelligence import (
    MIN_RELIABLE_SAMPLE,
    build_historical_benchmarks,
    detect_recurring_patterns,
    score_grievance_risk,
)


def history_row(submitted, resolved=None, sla_days=5, sensitive=False, identity_hiding=False,
                category_code="C001", department_code="D001", locality="Central Ward",
                taluka="Nanded", data_origin="SYNTHETIC_DEMO"):
    return SimpleNamespace(
        submission_date=submitted, resolution_date=resolved, sla_days=sla_days,
        status="Resolved" if resolved else "In Progress", sensitive=sensitive,
        identity_hiding=identity_hiding, category_code=category_code,
        department_code=department_code, broad_location_locality=locality,
        broad_location_taluka=taluka, category="Water Supply", data_origin=data_origin,
    )


class PredictiveIntelligenceTests(unittest.TestCase):
    def test_historical_benchmark_requires_completed_privacy_eligible_cases(self):
        today = date(2026, 12, 23)
        rows = [history_row(today - timedelta(days=12), today - timedelta(days=5), sla_days=5)
                for _ in range(MIN_RELIABLE_SAMPLE)]
        rows.append(history_row(today - timedelta(days=12), today - timedelta(days=4), sla_days=5, sensitive=True))
        cohort = build_historical_benchmarks(rows)[("department_category", "D001", "C001")]
        self.assertEqual(cohort["sample_size"], MIN_RELIABLE_SAMPLE)
        self.assertEqual(cohort["breach_rate"], 1.0)
        self.assertTrue(cohort["synthetic_only"])

    def test_sla_snapshot_is_used_and_approaching_deadline_is_high_risk(self):
        now = datetime(2026, 12, 23, 12, tzinfo=timezone.utc)
        grievance = SimpleNamespace(
            id=41, title="Water supply interruption", status="in_progress", category_code="C001",
            department_id=2, created_at=now - timedelta(days=6, hours=12),
            sla_days_snapshot=7, sla_due_at=now + timedelta(hours=12),
        )
        result = score_grievance_risk(
            grievance, {"sample_size": 12, "breach_rate": 0.6, "p75_resolution_days": 9}, now=now
        )
        self.assertEqual(result["sla_days"], 7)
        self.assertEqual(result["risk_level"], "high")
        self.assertGreaterEqual(result["risk_score"], 75)
        self.assertEqual(result["historical_sample_size"], 12)
        self.assertLessEqual(result["remaining_hours"], 24)

    def test_overdue_case_is_marked_breached(self):
        now = datetime(2026, 12, 23, 12, tzinfo=timezone.utc)
        grievance = SimpleNamespace(
            id=42, title="Road repair", status="assigned", category_code="C002", department_id=3,
            created_at=now - timedelta(days=6), sla_days_snapshot=5, sla_due_at=now - timedelta(days=1),
        )
        result = score_grievance_risk(grievance, None, now=now)
        self.assertEqual(result["risk_level"], "breached")
        self.assertEqual(result["risk_score"], 100)

    def test_small_historical_sample_is_not_presented_as_a_breach_rate(self):
        now = datetime(2026, 12, 23, 12, tzinfo=timezone.utc)
        grievance = SimpleNamespace(
            id=43, title="Streetlight not working", status="submitted", category_code="C003",
            department_id=4, created_at=now - timedelta(days=2), sla_days_snapshot=7,
            sla_due_at=now + timedelta(days=5),
        )
        result = score_grievance_risk(
            grievance, {"sample_size": MIN_RELIABLE_SAMPLE - 1, "breach_rate": 1.0}, now=now
        )
        self.assertIsNone(result["historical_breach_rate"])
        self.assertEqual(result["evidence_quality"], "limited_history")

    def test_recurring_detector_includes_resolved_cases_across_longer_window(self):
        today = date(2026, 12, 23)
        rows = [history_row(today - timedelta(days=d), today - timedelta(days=d - 2), locality="Old Town")
                for d in (4, 12, 22, 45, 70)]
        patterns = detect_recurring_patterns(rows, today=today)
        self.assertEqual(len(patterns), 1)
        self.assertEqual(patterns[0]["reports_30_days"], 3)
        self.assertEqual(patterns[0]["reports_90_days"], 5)
        self.assertEqual(patterns[0]["risk_level"], "moderate")

    def test_recurring_detector_excludes_protected_history(self):
        today = date(2026, 12, 23)
        rows = [history_row(today - timedelta(days=d), today - timedelta(days=d - 1),
                            sensitive=True, locality="Protected Area")
                for d in (1, 2, 3, 4, 5, 6)]
        self.assertEqual(detect_recurring_patterns(rows, today=today), [])


if __name__ == "__main__":
    unittest.main()
