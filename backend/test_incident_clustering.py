import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock

from app.models.incident import Incident
from app.services.incident_clustering import (
    MAX_DISTANCE_METERS,
    MIN_TEXT_SIMILARITY,
    _haversine_meters,
    _safe_coordinates,
    _text_similarity,
    cluster_grievance,
)


class IncidentClusteringUnitTests(unittest.TestCase):
    def test_haversine_distance_is_zero_for_same_point(self):
        self.assertAlmostEqual(_haversine_meters(18.52, 73.85, 18.52, 73.85), 0.0)

    def test_coordinates_are_range_checked(self):
        self.assertTrue(_safe_coordinates(18.52, 73.85))
        self.assertFalse(_safe_coordinates(91, 73.85))
        self.assertFalse(_safe_coordinates(None, 73.85))

    def test_text_similarity_handles_reordered_words(self):
        incident = SimpleNamespace(
            title="Large pothole causing problems on the main road",
            summary="A large pothole has developed on the main road near our residential locality.",
        )
        score = _text_similarity(
            "Damaged road and deep pothole near residential area",
            "There is a deep hole in the road near our neighbourhood. Vehicles struggle to cross.",
            incident,
        )
        self.assertGreaterEqual(score, MIN_TEXT_SIMILARITY)

    def test_protected_or_unlocated_grievance_is_skipped(self):
        db = MagicMock()
        grievance = SimpleNamespace(
            requires_human_review=True, is_sensitive=False, identity_hiding=False,
            category_code="C001", latitude=18.52, longitude=73.85,
        )
        result = cluster_grievance(db, grievance)
        self.assertEqual(result["status"], "skipped")
        db.query.assert_not_called()

    def test_missing_gps_is_skipped_without_external_provider(self):
        db = MagicMock()
        grievance = SimpleNamespace(
            requires_human_review=False, is_sensitive=False, identity_hiding=False,
            category_code="C001", latitude=None, longitude=None,
            title="Road pothole", description="Large pothole on the road",
        )
        result = cluster_grievance(db, grievance)
        self.assertEqual(result["reason"], "missing_or_invalid_coordinates")
        db.query.assert_not_called()

    def test_creates_incident_without_embedding_provider(self):
        db = MagicMock()
        db.query.return_value.filter.return_value.order_by.return_value.limit.return_value.all.return_value = []
        grievance = SimpleNamespace(
            id=101, requires_human_review=False, is_sensitive=False,
            identity_hiding=False, category_code="C001",
            latitude=18.5204, longitude=73.8567, title="Large pothole",
            description="A large pothole is damaging vehicles on the road.",
            department_id=4, location="Main road",
        )

        def assign_id():
            for call in db.add.call_args_list:
                value = call.args[0]
                if isinstance(value, Incident):
                    value.id = 501
        db.flush.side_effect = assign_id

        result = cluster_grievance(db, grievance)
        self.assertEqual(result["status"], "created")
        self.assertEqual(result["incident_id"], 501)
        added = [call.args[0] for call in db.add.call_args_list]
        self.assertTrue(any(isinstance(item, Incident) for item in added))
        self.assertGreater(MAX_DISTANCE_METERS, 0)


if __name__ == "__main__":
    unittest.main()
