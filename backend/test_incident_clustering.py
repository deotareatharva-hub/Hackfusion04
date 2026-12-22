import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from app.services.incident_clustering import (
    MAX_DISTANCE_METERS,
    MIN_SEMANTIC_SIMILARITY,
    _cosine_similarity,
    _haversine_meters,
    _safe_coordinates,
    cluster_grievance,
)


class IncidentClusteringUnitTests(unittest.TestCase):
    def test_cosine_similarity(self):
        self.assertAlmostEqual(_cosine_similarity([1, 0], [1, 0]), 1.0)
        self.assertAlmostEqual(_cosine_similarity([1, 0], [0, 1]), 0.0)
        self.assertEqual(_cosine_similarity([1], [1, 2]), 0.0)

    def test_haversine_distance_is_zero_for_same_point(self):
        self.assertAlmostEqual(_haversine_meters(18.52, 73.85, 18.52, 73.85), 0.0)

    def test_coordinates_are_range_checked(self):
        self.assertTrue(_safe_coordinates(18.52, 73.85))
        self.assertFalse(_safe_coordinates(91, 73.85))
        self.assertFalse(_safe_coordinates(None, 73.85))

    def test_protected_or_unlocated_grievance_is_skipped_before_embedding(self):
        grievance = SimpleNamespace(
            requires_human_review=True, is_sensitive=False, identity_hiding=False,
            category_code="C003", latitude=18.52, longitude=73.85,
        )
        with patch("app.services.incident_clustering.embed_text") as embed:
            result = cluster_grievance(MagicMock(), grievance)
        embed.assert_not_called()
        self.assertEqual(result["status"], "skipped")

    def test_embedding_failure_does_not_raise(self):
        grievance = SimpleNamespace(
            requires_human_review=False, is_sensitive=False, identity_hiding=False,
            category_code="C003", latitude=18.52, longitude=73.85,
            title="Water leak", description="Pipe leaking", id=1,
        )
        with patch("app.services.incident_clustering.embed_text", side_effect=RuntimeError("offline")):
            result = cluster_grievance(MagicMock(), grievance)
        self.assertEqual(result, {"status": "skipped", "reason": "embedding_unavailable"})

    def test_matching_thresholds_are_conservative(self):
        self.assertGreaterEqual(MIN_SEMANTIC_SIMILARITY, 0.75)
        self.assertGreater(MAX_DISTANCE_METERS, 0)


if __name__ == "__main__":
    unittest.main()
