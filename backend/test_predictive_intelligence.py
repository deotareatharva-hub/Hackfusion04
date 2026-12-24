import unittest
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace

from app.services.predictive_intelligence import (
    MIN_RELIABLE_SAMPLE,
    _is_verified_real_history_origin,
    build_historical_benchmarks,
    build_department_workload_forecast,
    detect_recurring_patterns,
    score_grievance_risk,
    predict_priority_and_escalation,
    build_priority_escalation_dashboard,
    score_officer_performance,
    build_officer_performance_dashboard,
)


def history_row(submitted, resolved=None, sla_days=5, sensitive=False, identity_hiding=False,
                category_code="C001", department_code="D001", locality="Central Ward",
                taluka="Nanded", data_origin="LIVE_PRODUCTION"):
    return SimpleNamespace(
        submission_date=submitted, resolution_date=resolved, sla_days=sla_days,
        status="Resolved" if resolved else "In Progress", sensitive=sensitive,
        identity_hiding=identity_hiding, category_code=category_code,
        department_code=department_code, broad_location_locality=locality,
        broad_location_taluka=taluka, category="Water Supply", data_origin=data_origin,
    )


class PredictiveIntelligenceTests(unittest.TestCase):
    def test_history_provenance_requires_explicit_real_source(self):
        self.assertTrue(_is_verified_real_history_origin("LIVE_PRODUCTION"))
        self.assertTrue(_is_verified_real_history_origin("VERIFIED_REAL_IMPORT"))
        self.assertFalse(_is_verified_real_history_origin("SYNTHETIC_DEMO"))
        self.assertFalse(_is_verified_real_history_origin("MOCK_DATA"))
        self.assertFalse(_is_verified_real_history_origin("NOT_REAL"))
        self.assertFalse(_is_verified_real_history_origin("UNVERIFIED_IMPORT"))
        self.assertFalse(_is_verified_real_history_origin(None))
        self.assertFalse(_is_verified_real_history_origin(""))

    def test_synthetic_history_is_excluded_from_historical_metrics(self):
        today = date(2026, 12, 23)
        synthetic = [
            history_row(
                today - timedelta(days=index + 1),
                today - timedelta(days=index),
                data_origin="SYNTHETIC_DEMO",
            )
            for index in range(12)
        ]
        self.assertEqual(build_historical_benchmarks(synthetic), {})
        self.assertEqual(detect_recurring_patterns(synthetic, today=today), [])

        department = SimpleNamespace(id=2, department_code="D001", name="Water")
        forecast = build_department_workload_forecast(
            [department],
            synthetic,
            [],
            [],
            now=datetime(2026, 12, 23, tzinfo=timezone.utc),
        )
        row = forecast["departments"][0]
        self.assertEqual(row["historical_submission_sample_size"], 0)
        self.assertIsNone(row["expected_incoming_7d"])
        self.assertIsNone(row["expected_incoming_30d"])
        self.assertIsNone(row["expected_completions_30d"])
        self.assertIsNone(row["projected_active_cases_30d"])

    def test_historical_benchmark_requires_completed_privacy_eligible_cases(self):
        today = date(2026, 12, 23)
        rows = [history_row(today - timedelta(days=12), today - timedelta(days=5), sla_days=5)
                for _ in range(MIN_RELIABLE_SAMPLE)]
        rows.append(history_row(today - timedelta(days=12), today - timedelta(days=4), sla_days=5, sensitive=True))
        cohort = build_historical_benchmarks(rows)[("department_category", "D001", "C001")]
        self.assertEqual(cohort["sample_size"], MIN_RELIABLE_SAMPLE)
        self.assertEqual(cohort["breach_rate"], 1.0)
        self.assertNotIn("synthetic_only", cohort)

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


    def test_department_workload_forecast_combines_live_load_and_historical_baseline(self):
        today = date(2026, 12, 23)
        now = datetime(2026, 12, 23, 12, tzinfo=timezone.utc)
        department = SimpleNamespace(id=2, department_code="D002", name="Water Supply Department")
        history = [
            history_row(
                today - timedelta(days=20 + index * 18),
                today - timedelta(days=10 + index * 18),
                department_code="D002",
            )
            for index in range(16)
        ]
        active = [
            SimpleNamespace(
                id=index + 1,
                department_id=2,
                status="in_progress" if index < 4 else "assigned",
                is_sensitive=False,
                identity_hiding=False,
            )
            for index in range(6)
        ]
        officers = [
            SimpleNamespace(department_id=2, availability_status="available", activation_pending=False),
            SimpleNamespace(department_id=2, availability_status="busy", activation_pending=False),
            SimpleNamespace(department_id=2, availability_status="on_leave", activation_pending=False),
            SimpleNamespace(department_id=2, availability_status="available", activation_pending=True),
        ]

        result = build_department_workload_forecast(
            [department], history, active, officers, now=now
        )
        item = result["departments"][0]

        self.assertEqual(result["summary"]["current_active_cases"], 6)
        self.assertEqual(result["summary"]["active_officers"], 2)
        self.assertEqual(item["active_cases_per_officer"], 3.0)
        self.assertEqual(item["history_coverage_days"], 271)
        self.assertEqual(item["expected_incoming_7d"], 0.4)
        self.assertEqual(item["expected_incoming_30d"], 1.8)
        self.assertEqual(item["expected_completions_30d"], 1.8)
        self.assertEqual(item["projected_active_cases_30d"], 6.0)
        self.assertEqual(item["data_quality"], "historical_baseline")
        self.assertNotIn("synthetic/demo", " ".join(result["warnings"]))

    def test_department_workload_forecast_excludes_protected_history_and_live_cases(self):
        today = date(2026, 12, 23)
        department = SimpleNamespace(id=2, department_code="D002", name="Water Supply Department")
        history = [
            history_row(today - timedelta(days=10), today - timedelta(days=5), department_code="D002")
            for _ in range(8)
        ]
        history.extend([
            history_row(today - timedelta(days=10), today - timedelta(days=5), department_code="D002", sensitive=True)
            for _ in range(20)
        ])
        active = [
            SimpleNamespace(id=1, department_id=2, status="submitted", is_sensitive=False, identity_hiding=False),
            SimpleNamespace(id=2, department_id=2, status="submitted", is_sensitive=True, identity_hiding=False),
            SimpleNamespace(id=3, department_id=2, status="submitted", is_sensitive=False, identity_hiding=True),
        ]

        result = build_department_workload_forecast(
            [department], history, active, [], now=datetime(2026, 12, 23, tzinfo=timezone.utc)
        )
        item = result["departments"][0]

        self.assertEqual(item["historical_submission_sample_size"], 8)
        self.assertEqual(item["current_active_cases"], 1)
        self.assertTrue(item["staffing_gap"])
        self.assertIsNone(item["projected_active_cases_30d"])

    def test_department_workload_forecast_marks_missing_history_unavailable(self):
        department = SimpleNamespace(id=9, department_code="D009", name="Unrepresented Department")
        result = build_department_workload_forecast(
            [department],
            [],
            [],
            [],
            now=datetime(2026, 12, 23, tzinfo=timezone.utc),
        )
        item = result["departments"][0]

        self.assertEqual(item["data_quality"], "insufficient_history")
        self.assertIsNone(item["expected_incoming_7d"])
        self.assertIsNone(item["expected_incoming_30d"])
        self.assertIsNone(item["projected_active_cases_30d"])
        self.assertEqual(result["summary"]["departments_without_forecast"], 1)

    def test_department_workload_forecast_is_scoped_to_requested_department(self):
        departments = [
            SimpleNamespace(id=2, department_code="D002", name="Water"),
            SimpleNamespace(id=3, department_code="D003", name="Sanitation"),
        ]
        result = build_department_workload_forecast(
            departments,
            [],
            [],
            [],
            now=datetime(2026, 12, 23, tzinfo=timezone.utc),
            department_id=2,
        )
        self.assertEqual([row["department_id"] for row in result["departments"]], [2])

    def test_priority_prediction_respects_category_baseline_without_mutating_case(self):
        grievance = SimpleNamespace(
            id=70, title="Water supply issue", status="in_progress", priority="low",
            requires_human_review=False, assigned_officer_id=15, ai_review_data={},
        )
        category = SimpleNamespace(default_priority="HIGH")
        risk = {
            "risk_level": "medium", "risk_score": 55, "historical_sample_size": 3,
            "historical_breach_rate": None, "risk_reasons": ["SLA pressure is increasing."],
        }

        result = predict_priority_and_escalation(grievance, risk, category)

        self.assertEqual(result["current_priority"], "low")
        self.assertEqual(result["predicted_priority"], "high")
        self.assertTrue(result["priority_change_recommended"])
        self.assertEqual(result["escalation_level"], "watch")
        self.assertEqual(grievance.priority, "low")

    def test_breached_case_recommends_critical_priority_and_immediate_escalation(self):
        grievance = SimpleNamespace(
            id=71, title="Road damage", status="in_progress", priority="high",
            requires_human_review=False, assigned_officer_id=21, ai_review_data={},
        )
        risk = {
            "risk_level": "breached", "risk_score": 100, "historical_sample_size": 12,
            "historical_breach_rate": 0.6, "risk_reasons": ["SLA deadline passed."],
        }

        result = predict_priority_and_escalation(grievance, risk)

        self.assertEqual(result["predicted_priority"], "critical")
        self.assertEqual(result["escalation_level"], "immediate")
        self.assertIn("assigned Officer", result["escalation_target"])
        self.assertTrue(any("deadline has passed" in reason.lower() for reason in result["priority_reasons"]))

    def test_public_safety_policy_flag_triggers_high_priority_and_same_day_review(self):
        grievance = SimpleNamespace(
            id=72, title="Possible public hazard", status="in_progress", priority="medium",
            requires_human_review=False, assigned_officer_id=None,
            ai_review_data={"policy_flags": ["PUBLIC_SAFETY_RISK"]},
        )
        risk = {"risk_level": "low", "risk_score": 20, "historical_sample_size": 0}

        result = predict_priority_and_escalation(grievance, risk)

        self.assertEqual(result["predicted_priority"], "high")
        self.assertEqual(result["escalation_level"], "same_day")
        self.assertEqual(result["escalation_target"], "Department Admin")

    def test_pending_review_is_routed_to_system_admin_not_department_escalation(self):
        grievance = SimpleNamespace(
            id=73, title="Needs review", status="pending_review", priority="medium",
            requires_human_review=True, assigned_officer_id=None, ai_review_data={},
        )
        risk = {"risk_level": "low", "risk_score": 10, "historical_sample_size": 0}

        result = predict_priority_and_escalation(grievance, risk)

        self.assertEqual(result["escalation_level"], "system_admin_review")
        self.assertEqual(result["escalation_target"], "System Admin")
        self.assertIn("Do not bypass review", result["escalation_action"])

    def test_priority_escalation_dashboard_summarizes_recommendations(self):
        cases = [
            {"current_priority": "medium", "predicted_priority": "critical", "priority_change_recommended": True,
             "escalation_level": "immediate", "risk_score": 100},
            {"current_priority": "low", "predicted_priority": "high", "priority_change_recommended": True,
             "escalation_level": "system_admin_review", "risk_score": 30},
            {"current_priority": "medium", "predicted_priority": "medium", "priority_change_recommended": False,
             "escalation_level": "watch", "risk_score": 55},
        ]

        result = build_priority_escalation_dashboard(cases)

        self.assertEqual(result["summary"]["cases_analyzed"], 3)
        self.assertEqual(result["summary"]["priority_increases_recommended"], 2)
        self.assertEqual(result["summary"]["high_or_critical_recommended"], 2)
        self.assertEqual(result["summary"]["immediate_escalations"], 1)
        self.assertEqual(result["summary"]["system_admin_reviews"], 1)
        self.assertEqual(result["cases"][0]["predicted_priority"], "critical")

    def test_officer_performance_score_uses_sla_efficiency_and_minimum_sample(self):
        officer = {
            "user_id": 90,
            "full_name": "Officer One",
            "department_id": 2,
            "designation": "Field Officer",
        }
        base = datetime(2026, 12, 1, tzinfo=timezone.utc)
        rows = []
        for index in range(5):
            submitted = base + timedelta(days=index * 2)
            assigned = submitted + timedelta(days=1)
            due = submitted + timedelta(days=5)
            completed = assigned + timedelta(days=1)
            resolution = SimpleNamespace(
                assigned_officer_id=90,
                completed_by_user_id=90,
                status="resolved",
                assigned_at=assigned,
                created_at=assigned,
                start_at=assigned + timedelta(hours=1),
                completed_at=completed,
                citizen_rework_count=0,
                citizen_rating=None,
            )
            grievance = SimpleNamespace(
                created_at=submitted,
                sla_due_at=due,
                is_sensitive=False,
                identity_hiding=False,
            )
            rows.append((resolution, grievance))

        result = score_officer_performance(officer, rows)

        self.assertEqual(result["completed_cases"], 5)
        self.assertEqual(result["sla_eligible_cases"], 5)
        self.assertEqual(result["sla_adherence_pct"], 100.0)
        self.assertEqual(result["avg_resolution_days"], 1.0)
        self.assertEqual(result["avg_active_work_days"], 0.96)
        self.assertEqual(result["resolution_efficiency_score"], 87.5)
        self.assertEqual(result["resolution_quality_score"], 100.0)
        self.assertEqual(result["overall_score"], 95.6)
        self.assertEqual(result["score_status"], "scored")
        self.assertEqual(result["citizen_rating_count"], 0)

    def test_officer_score_excludes_late_assignment_and_protected_cases(self):
        officer = {"user_id": 91, "full_name": "Officer Two", "department_id": 2}
        base = datetime(2026, 12, 1, tzinfo=timezone.utc)
        rows = []
        for index in range(5):
            submitted = base + timedelta(days=index * 2)
            due = submitted + timedelta(days=5)
            assigned = submitted + (timedelta(days=4, hours=12) if index < 2 else timedelta(days=1))
            completed = assigned + timedelta(hours=2)
            resolution = SimpleNamespace(
                assigned_officer_id=91, completed_by_user_id=91, status="resolved",
                assigned_at=assigned, created_at=assigned, start_at=assigned,
                completed_at=completed, citizen_rework_count=0, citizen_rating=None,
            )
            grievance = SimpleNamespace(
                created_at=submitted, sla_due_at=due, is_sensitive=False, identity_hiding=False,
            )
            rows.append((resolution, grievance))
        protected_resolution = SimpleNamespace(
            assigned_officer_id=91, completed_by_user_id=91, status="resolved",
            assigned_at=base, created_at=base, start_at=base,
            completed_at=base + timedelta(hours=1), citizen_rework_count=0,
        )
        protected_grievance = SimpleNamespace(
            created_at=base, sla_due_at=base + timedelta(days=5),
            is_sensitive=True, identity_hiding=False,
        )
        rows.append((protected_resolution, protected_grievance))

        result = score_officer_performance(officer, rows)

        self.assertEqual(result["completed_cases"], 5)
        self.assertEqual(result["sla_eligible_cases"], 3)
        self.assertEqual(result["assignment_delay_excluded_cases"], 2)
        self.assertEqual(result["sla_adherence_pct"], 100.0)
        self.assertEqual(result["score_status"], "scored")

    def test_officer_quality_score_decreases_after_citizen_rework(self):
        officer = {"user_id": 92, "full_name": "Officer Three", "department_id": 2}
        base = datetime(2026, 12, 1, tzinfo=timezone.utc)
        rows = []
        for index in range(5):
            submitted = base + timedelta(days=index)
            assigned = submitted + timedelta(hours=2)
            resolution = SimpleNamespace(
                assigned_officer_id=92, completed_by_user_id=92, status="resolved",
                assigned_at=assigned, created_at=assigned, start_at=assigned,
                completed_at=assigned + timedelta(hours=12),
                citizen_rework_count=2 if index == 0 else 0,
                citizen_rating=2 if index == 0 else None,
            )
            grievance = SimpleNamespace(
                created_at=submitted, sla_due_at=submitted + timedelta(days=5),
                is_sensitive=False, identity_hiding=False,
            )
            rows.append((resolution, grievance))

        result = score_officer_performance(officer, rows)

        self.assertEqual(result["rework_cases"], 1)
        self.assertEqual(result["total_rework_events"], 2)
        self.assertEqual(result["rework_rate_pct"], 20.0)
        self.assertEqual(result["resolution_quality_score"], 88.0)
        self.assertEqual(result["citizen_rating_average"], 2.0)
        self.assertEqual(result["citizen_rating_count"], 1)

    def test_officer_score_is_withheld_until_minimum_sample_is_met(self):
        officer = {"user_id": 93, "full_name": "Officer Four", "department_id": 2}
        base = datetime(2026, 12, 1, tzinfo=timezone.utc)
        rows = []
        for index in range(4):
            assigned = base + timedelta(days=index)
            resolution = SimpleNamespace(
                assigned_officer_id=93, completed_by_user_id=93, status="resolved",
                assigned_at=assigned, created_at=assigned, start_at=assigned,
                completed_at=assigned + timedelta(hours=1), citizen_rework_count=0,
            )
            grievance = SimpleNamespace(
                created_at=assigned - timedelta(hours=1),
                sla_due_at=assigned + timedelta(days=4),
                is_sensitive=False, identity_hiding=False,
            )
            rows.append((resolution, grievance))

        result = score_officer_performance(officer, rows)

        self.assertEqual(result["completed_cases"], 4)
        self.assertIsNone(result["overall_score"])
        self.assertEqual(result["score_status"], "insufficient_data")
        self.assertIn("1 more completed case", result["status_reason"])

    def test_officer_performance_dashboard_includes_officers_without_completed_cases(self):
        officers = [
            {"user_id": 94, "full_name": "Officer Five", "department_id": 2},
            {"user_id": 95, "full_name": "Officer Six", "department_id": 2},
        ]
        result = build_officer_performance_dashboard(officers, [])

        self.assertEqual(result["summary"]["officers_analyzed"], 2)
        self.assertEqual(result["summary"]["officers_with_reliable_score"], 0)
        self.assertEqual(len(result["officers"]), 2)
        self.assertTrue(all(item["overall_score"] is None for item in result["officers"]))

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
