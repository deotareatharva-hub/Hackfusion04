import unittest
from types import SimpleNamespace
from unittest.mock import patch

from app.ai.nodes.category_matcher import category_matcher
from app.ai.nodes.intake import _parse_json_response


class FakeQuery:
    def __init__(self, rows):
        self.rows = rows

    def all(self):
        return self.rows


class FakeSession:
    def __init__(self, rows):
        self.rows = rows
        self.closed = False

    def query(self, _model):
        return FakeQuery(self.rows)

    def close(self):
        self.closed = True


class AICategoryPipelineTests(unittest.TestCase):
    def setUp(self):
        self.categories = [
            SimpleNamespace(
                category_code="C003",
                category="Water Supply",
                subcategory="Pipeline leakage",
                responsible_department="Water Supply Department",
            ),
            SimpleNamespace(
                category_code="C004",
                category="Water Supply",
                subcategory="Irregular water supply",
                responsible_department="Water Supply Department",
            ),
        ]

    def test_parser_accepts_json_code_fence(self):
        result = _parse_json_response(
            '```json\n{"category_code":"C003","confidence":0.91}\n```'
        )
        self.assertEqual(result["category_code"], "C003")
        self.assertEqual(result["confidence"], 0.91)

    def test_official_category_code_is_verified_and_matched(self):
        session = FakeSession(self.categories)
        state = {
            "title": "Water pipeline leakage",
            "description": "Water is leaking from the main supply pipeline.",
            "ai_category": "Water Supply / Pipeline leakage",
            "category_code": "C003",
            "confidence": 0.91,
        }
        with patch(
            "app.ai.nodes.category_matcher.SessionLocal",
            return_value=session,
        ):
            result = category_matcher(state)

        self.assertEqual(result["category_match_status"], "matched")
        self.assertEqual(result["category_code"], "C003")
        self.assertEqual(
            result["category_match_details"]["match_method"],
            "official_category_id",
        )
        self.assertTrue(session.closed)

    def test_low_confidence_decision_stays_in_human_review(self):
        session = FakeSession(self.categories)
        state = {
            "title": "Road issue",
            "description": "There is a problem with a road.",
            "ai_category": "Roads and Infrastructure / Potholes",
            "category_match_status": "ambiguous",
            "category_match_details": {
                "reason": "The AI confidence was below the safe matching threshold."
            },
        }
        with patch(
            "app.ai.nodes.category_matcher.SessionLocal",
            return_value=session,
        ):
            result = category_matcher(state)

        self.assertEqual(result["category_match_status"], "ambiguous")
        self.assertTrue(result["requires_human_review"])
        self.assertNotIn("category_code", result)
        self.assertTrue(session.closed)

    def test_unknown_category_code_is_not_accepted(self):
        session = FakeSession(self.categories)
        state = {
            "title": "Water pipeline issue",
            "description": "Water is leaking.",
            "category_code": "C999",
            "ai_category": "Water Supply",
        }
        with patch(
            "app.ai.nodes.category_matcher.SessionLocal",
            return_value=session,
        ):
            result = category_matcher(state)

        self.assertNotEqual(result["category_match_status"], "matched")
        self.assertTrue(result["requires_human_review"])
        self.assertNotIn("category_code", result)
        self.assertTrue(session.closed)


if __name__ == "__main__":
    unittest.main()
