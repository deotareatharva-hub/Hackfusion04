import unittest

from app.services.incident_impact import (
    calculate_incident_impact,
    detect_safety_signal,
)


class IncidentImpactTests(unittest.TestCase):
    def test_more_affected_citizens_and_report_growth_increase_score(self):
        baseline = calculate_incident_impact(
            affected_citizens=1,
            reports_last_6h=0,
            max_geographic_spread_m=0,
            distinct_locations=1,
            service_priority="medium",
            overdue_reports=0,
            due_soon_reports=0,
            oldest_open_hours=1,
            evidence_reports=0,
        )
        growing = calculate_incident_impact(
            affected_citizens=12,
            reports_last_6h=5,
            max_geographic_spread_m=650,
            distinct_locations=3,
            service_priority="medium",
            overdue_reports=1,
            due_soon_reports=0,
            oldest_open_hours=30,
            evidence_reports=2,
        )
        self.assertGreater(growing["score"], baseline["score"])
        self.assertEqual(growing["priority"], "high")

    def test_explicit_safety_signal_is_critical_even_for_one_report(self):
        signal = detect_safety_signal(["There is an exposed wire near the school."])
        result = calculate_incident_impact(
            affected_citizens=1,
            reports_last_6h=1,
            max_geographic_spread_m=0,
            distinct_locations=1,
            service_priority="low",
            overdue_reports=0,
            due_soon_reports=0,
            oldest_open_hours=0,
            evidence_reports=0,
            safety_signal=signal,
        )
        self.assertEqual(signal, "exposed wire")
        self.assertEqual(result["priority"], "critical")
        self.assertEqual(result["score"], 12)

    def test_distinct_location_spread_contributes_to_score_without_gps(self):
        one = calculate_incident_impact(
            affected_citizens=2,
            reports_last_6h=0,
            max_geographic_spread_m=0,
            distinct_locations=1,
            service_priority="low",
            overdue_reports=0,
            due_soon_reports=0,
            oldest_open_hours=1,
            evidence_reports=0,
        )
        several = calculate_incident_impact(
            affected_citizens=2,
            reports_last_6h=0,
            max_geographic_spread_m=0,
            distinct_locations=4,
            service_priority="low",
            overdue_reports=0,
            due_soon_reports=0,
            oldest_open_hours=1,
            evidence_reports=0,
        )
        self.assertGreater(several["score"], one["score"])
        self.assertEqual(several["components"]["geographic_spread"], 15)


if __name__ == "__main__":
    unittest.main()
