import unittest
from datetime import date, timedelta
from types import SimpleNamespace

from app.services.hotspot_prevention import explain_hotspot
from app.services.predictive_intelligence import detect_recurring_patterns


class HotspotPreventionTests(unittest.TestCase):
    def test_drainage_hotspot_suggests_inspection_and_desilting(self):
        result = explain_hotspot({"category": "Drainage blockage"})
        self.assertEqual(result["root_cause_confidence"], "category_based_hypothesis")
        self.assertIn("blocked drains", result["possible_root_cause"])
        self.assertTrue(any("desilt" in action.lower() for action in result["preventive_actions"]))

    def test_unknown_category_does_not_invent_a_root_cause(self):
        result = explain_hotspot({"category": "Unknown civic issue"})
        self.assertEqual(result["root_cause_confidence"], "insufficient_evidence")
        self.assertIn("do not identify", result["possible_root_cause"])
        self.assertTrue(result["preventive_actions"])

    def test_synthetic_history_never_creates_a_hotspot(self):
        today = date(2026, 12, 30)
        rows = [
            SimpleNamespace(
                submission_date=today - timedelta(days=i),
                category_code="C001",
                category="Drainage blockage",
                department_code="D001",
                broad_location_locality="Central Ward",
                broad_location_taluka="Nanded",
                sensitive=False,
                identity_hiding=False,
                data_origin="SYNTHETIC_DEMO",
            )
            for i in range(1, 7)
        ]
        self.assertEqual(detect_recurring_patterns(rows, today=today), [])


if __name__ == "__main__":
    unittest.main()
