import json
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from app.ai.nodes import civic_relevance


class FakeQuery:
    def __init__(self, categories):
        self.categories = categories

    def order_by(self, *_args):
        return self

    def all(self):
        return self.categories


class FakeDB:
    def __init__(self):
        self.categories = [
            SimpleNamespace(
                category_code="C001",
                category="Water Supply",
                subcategory="Pipeline leakage",
                responsible_department="Water Department",
            ),
            SimpleNamespace(
                category_code="C002",
                category="Street Lighting and Electricity",
                subcategory="Streetlight failure",
                responsible_department="Electricity Department",
            ),
        ]

    def query(self, _model):
        return FakeQuery(self.categories)


class CivicRelevanceGateTests(unittest.TestCase):
    def setUp(self):
        self.db = FakeDB()
        self.state = {
            "title": "My mobile is not charging",
            "description": "My personal mobile phone is not charging.",
        }

    def run_gate_with(self, result):
        def fake_generate(**kwargs):
            validated = kwargs["parse_and_validate"](json.dumps(result))
            return validated, "gemini", None

        with patch.object(civic_relevance, "generate_intake_result", side_effect=fake_generate):
            return civic_relevance.civic_relevance_gate(dict(self.state), self.db)

    def test_private_mobile_issue_is_out_of_scope(self):
        state = self.run_gate_with({
            "is_civic_grievance": False,
            "relevance_status": "out_of_scope",
            "relevance_reason": "This is a personal mobile device issue.",
            "matched_domain": "none",
        })
        self.assertEqual(state["civic_relevance_status"], "out_of_scope")
        self.assertFalse(state["is_civic_grievance"])
        self.assertEqual(state["civic_matched_domain"], "none")

    def test_public_streetlight_issue_is_in_scope(self):
        self.state = {
            "title": "Streetlights are not working",
            "description": "The public streetlights in our area have been off for two nights.",
        }
        state = self.run_gate_with({
            "is_civic_grievance": True,
            "relevance_status": "in_scope",
            "relevance_reason": "A public streetlight service is affected.",
            "matched_domain": "Street Lighting and Electricity — Streetlight failure",
        })
        self.assertEqual(state["civic_relevance_status"], "in_scope")
        self.assertTrue(state["is_civic_grievance"])

    def test_inconsistent_status_and_boolean_are_rejected(self):
        with self.assertRaises(ValueError):
            self.run_gate_with({
                "is_civic_grievance": True,
                "relevance_status": "out_of_scope",
                "relevance_reason": "This is a personal device issue.",
                "matched_domain": "none",
            })

    def test_invented_domain_is_rejected(self):
        with self.assertRaises(ValueError):
            self.run_gate_with({
                "is_civic_grievance": True,
                "relevance_status": "in_scope",
                "relevance_reason": "A public service is affected.",
                "matched_domain": "Mobile Device Repair — Personal devices",
            })


if __name__ == "__main__":
    unittest.main()
