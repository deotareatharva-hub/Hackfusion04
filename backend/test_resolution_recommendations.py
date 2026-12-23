import unittest

from app.services.resolution_recommendations import build_performance_support_steps, validate_resolution_recommendation


def valid_plan():
    return {
        "summary": "Inspect the reported issue and coordinate corrective work.",
        "risk_level": "moderate",
        "issue_assessment": "The reported condition must be confirmed at the recorded location.",
        "recommended_steps": [
            {"title": "Review report", "action": "Confirm complaint and location.", "reason": "Work must address reported facts.", "expected_evidence": "Inspection notes.", "checkpoint_hours": 12},
            {"title": "Inspect issue", "action": "Arrange authorized inspection.", "reason": "Cause must be verified.", "expected_evidence": "Inspection findings.", "checkpoint_hours": 24},
            {"title": "Verify result", "action": "Check the outcome against the complaint.", "reason": "Completion requires verification.", "expected_evidence": "Verification note.", "checkpoint_hours": 0},
        ],
        "verification_checklist": ["Original issue checked.", "Corrective result verified."],
        "required_resources": ["Authorized inspection staff."],
        "safety_notes": ["Use qualified staff for hazardous work."],
    }


class ResolutionRecommendationTests(unittest.TestCase):
    def test_valid_plan_is_normalized_with_stable_ids(self):
        result = validate_resolution_recommendation(valid_plan())
        self.assertEqual(result["steps"][0]["step_id"], "action_1")
        self.assertFalse(result["steps"][0]["is_performance_support"])

    def test_invalid_plan_without_verification_is_rejected(self):
        value = valid_plan()
        value["verification_checklist"] = []
        with self.assertRaises(ValueError):
            validate_resolution_recommendation(value)

    def test_invalid_checkpoint_is_rejected(self):
        value = valid_plan()
        value["recommended_steps"][0]["checkpoint_hours"] = -1
        with self.assertRaises(ValueError):
            validate_resolution_recommendation(value)

    def test_low_sla_and_slow_completion_add_support_steps(self):
        steps = build_performance_support_steps({
            "score_status": "scored", "completed_cases": 6, "sla_eligible_cases": 5, "sla_adherence_pct": 60,
            "resolution_efficiency_score": 55, "resolution_quality_score": 97,
            "score_band": "coaching_recommended",
        })
        self.assertEqual(len(steps), 2)
        self.assertIn("SLA", steps[0]["title"])
        self.assertIn("milestones", steps[1]["title"])

    def test_rework_history_adds_quality_check(self):
        steps = build_performance_support_steps({
            "score_status": "scored", "completed_cases": 8, "sla_eligible_cases": 6, "sla_adherence_pct": 95,
            "resolution_efficiency_score": 90, "resolution_quality_score": 70,
        })
        self.assertEqual(len(steps), 1)
        self.assertIn("quality", steps[0]["title"].lower())

    def test_insufficient_history_does_not_infer_slow_performance(self):
        steps = build_performance_support_steps({
            "completed_cases": 2, "sla_eligible_cases": 1, "sla_adherence_pct": 0,
            "resolution_efficiency_score": 1, "resolution_quality_score": 50,
        })
        self.assertEqual(steps, [])

    def test_unscored_officer_does_not_receive_performance_based_labels(self):
        steps = build_performance_support_steps({
            "score_status": "insufficient_data",
            "completed_cases": 4,
            "sla_eligible_cases": 4,
            "sla_adherence_pct": 0,
            "resolution_efficiency_score": 1,
            "resolution_quality_score": 20,
        })
        self.assertEqual(steps, [])

    def test_strong_performance_does_not_add_extra_steps(self):
        steps = build_performance_support_steps({
            "score_status": "scored", "completed_cases": 8, "sla_eligible_cases": 8, "sla_adherence_pct": 100,
            "resolution_efficiency_score": 95, "resolution_quality_score": 100,
            "score_band": "strong",
        })
        self.assertEqual(steps, [])


if __name__ == "__main__":
    unittest.main()
