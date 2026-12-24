import unittest
from unittest.mock import MagicMock, patch

from app.ai.nodes.historical_retriever import (
    MIN_SIMILARITY,
    _build_summary,
    _rationale,
    historical_retriever,
)


class HistoricalRetrieverTests(unittest.TestCase):
    def test_summary_synthesizes_categories_and_resolution_precedents(self):
        summary = _build_summary([
            {"category": "Water Supply", "resolution_text": "Repaired the leaking valve."},
            {"category": "Water Supply", "resolution_text": "Replaced damaged pipe."},
            {"category": "Roads", "resolution_text": ""},
        ])
        self.assertIn("Retrieved 3", summary)
        self.assertIn("Water Supply (2)", summary)
        self.assertIn("Repaired the leaking valve", summary)

    def test_rationale_explains_similarity_and_category_difference(self):
        case = MagicMock()
        case.category_code = "C003"
        case.resolution_text = "Valve repaired"
        rationale = _rationale(case, 0.82, "C001")
        self.assertIn("82%", rationale)
        self.assertIn("category differs", rationale.lower())
        self.assertIn("recorded resolution", rationale.lower())

    def test_retrieval_failure_is_non_blocking_and_evidence_only(self):
        state = {"title": "Water supply interruption", "description": "No water for two days in our locality."}
        with patch("app.ai.nodes.historical_retriever.embed_text", side_effect=RuntimeError("provider down")):
            result = historical_retriever(state, db=MagicMock())
        self.assertEqual(result["historical_retrieval_status"], "unavailable")
        self.assertEqual(result["historical_retrieval_error_type"], "RuntimeError")
        self.assertEqual(result["similar_grievances"], [])
        self.assertIn("supporting evidence only", result["historical_evidence_summary"])
        self.assertNotIn("requires_human_review", result)

    def test_minimum_similarity_is_bounded(self):
        self.assertGreaterEqual(MIN_SIMILARITY, 0.0)
        self.assertLessEqual(MIN_SIMILARITY, 1.0)


if __name__ == "__main__":
    unittest.main()
