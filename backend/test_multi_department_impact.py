import json
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from app.ai.nodes import multi_department_impact


class FakeQuery:
    def __init__(self, rows):
        self.rows = rows

    def filter(self, *_args, **_kwargs):
        return self

    def order_by(self, *_args, **_kwargs):
        return self

    def all(self):
        return self.rows


class FakeSession:
    def __init__(self, departments, categories):
        self.departments = departments
        self.categories = categories
        self.closed = False

    def query(self, model):
        if model.__name__ == "Department":
            return FakeQuery(self.departments)
        if model.__name__ == "GrievanceCategory":
            return FakeQuery(self.categories)
        raise AssertionError(f"Unexpected model queried: {model}")

    def close(self):
        self.closed = True


class MultiDepartmentImpactTests(unittest.TestCase):
    def setUp(self):
        self.departments = [
            SimpleNamespace(
                id=1,
                department_code="WTR",
                name="Water Supply",
                description="Public water distribution and pipeline repair",
                jurisdiction_type="taluka",
                jurisdiction_mapping="all",
                is_active=True,
            ),
            SimpleNamespace(
                id=2,
                department_code="RDS",
                name="Roads",
                description="Public road maintenance and restoration",
                jurisdiction_type="taluka",
                jurisdiction_mapping="all",
                is_active=True,
            ),
            SimpleNamespace(
                id=3,
                department_code="ELC",
                name="Electricity",
                description="Street lighting and public electricity distribution",
                jurisdiction_type="taluka",
                jurisdiction_mapping="all",
                is_active=True,
            ),
        ]
        self.categories = [
            SimpleNamespace(
                category_code="C003",
                category="Water Supply",
                subcategory="Pipeline leakage",
                responsible_department_id=1,
            ),
        ]
        self.session = FakeSession(self.departments, self.categories)
        self.state = {
            "title": "नळाची पाईप फुटली",
            "description": (
                "नळाची पाईप फुटली आणि पाणी रस्त्यावर वाहत आहे. "
                "यामुळे रस्त्याचा भाग खराब झाला आहे."
            ),
            "category_code": "C003",
            "confidence": 0.92,
            "category_match_details": {"match_method": "official_category_id"},
            "audit_actions": [],
        }

    def run_agent_with(self, model_result):
        def fake_generate(**kwargs):
            validated = kwargs["parse_and_validate"](json.dumps(
                model_result,
                ensure_ascii=False,
            ))
            return validated, "gemini", None

        with (
            patch.object(
                multi_department_impact,
                "SessionLocal",
                return_value=self.session,
            ),
            patch.object(
                multi_department_impact,
                "generate_intake_result",
                side_effect=fake_generate,
            ),
        ):
            return multi_department_impact.multi_department_impact_agent(
                dict(self.state)
            )

    def valid_model_result(self):
        return {
            "impacts": [
                {
                    "department_code": "WTR",
                    "service": "पाणीपुरवठा",
                    "evidence": "नळाची पाईप फुटली",
                    "work_summary": "फुटलेली पाईप तपासून दुरुस्त करणे.",
                    "confidence": 0.96,
                },
                {
                    "department_code": "RDS",
                    "service": "रस्ते",
                    "evidence": "रस्त्याचा भाग खराब झाला आहे",
                    "work_summary": "खराब झालेल्या रस्त्याची पाहणी करून दुरुस्ती करणे.",
                    "confidence": 0.88,
                },
            ],
            "dependencies": [
                {
                    "task_department_code": "RDS",
                    "depends_on_department_code": "WTR",
                    "reason": "रस्त्याची अंतिम दुरुस्ती पाण्याची गळती थांबल्यानंतर करावी.",
                    "confidence": 0.82,
                },
            ],
        }

    def test_detects_two_departments_from_marathi_evidence(self):
        state = self.run_agent_with(self.valid_model_result())
        self.assertEqual(state["multi_department_detection_status"], "completed")
        self.assertTrue(state["is_multi_department"])
        self.assertEqual(
            [item["department_code"] for item in state["multi_department_impacts"]],
            ["WTR", "RDS"],
        )
        self.assertEqual(
            state["multi_department_suggested_dependencies"][0]["task_department_code"],
            "RDS",
        )
        self.assertTrue(self.session.closed)

    def test_rejects_department_not_in_active_directory(self):
        result = self.valid_model_result()
        result["impacts"][1]["department_code"] = "FAKE"
        state = self.run_agent_with(result)
        self.assertEqual(state["multi_department_detection_status"], "unavailable")
        self.assertIsNone(state["is_multi_department"])
        self.assertTrue(state["requires_human_review"])
        self.assertFalse(state["auto_resolution_allowed"])

    def test_rejects_evidence_not_present_in_citizen_complaint(self):
        result = self.valid_model_result()
        result["impacts"][1]["evidence"] = "The electricity transformer exploded"
        state = self.run_agent_with(result)
        self.assertEqual(state["multi_department_detection_status"], "unavailable")
        self.assertTrue(state["requires_human_review"])

    def test_rejects_cyclic_department_dependencies(self):
        result = self.valid_model_result()
        result["dependencies"].append({
            "task_department_code": "WTR",
            "depends_on_department_code": "RDS",
            "reason": "This would create a circular prerequisite.",
            "confidence": 0.8,
        })
        state = self.run_agent_with(result)
        self.assertEqual(state["multi_department_detection_status"], "unavailable")
        self.assertTrue(state["requires_human_review"])

    def test_official_primary_category_department_is_not_lost(self):
        result = self.valid_model_result()
        result["impacts"] = [result["impacts"][1]]
        result["dependencies"] = []
        state = self.run_agent_with(result)
        self.assertEqual(state["multi_department_detection_status"], "completed")
        self.assertTrue(state["is_multi_department"])
        self.assertEqual(
            {item["department_code"] for item in state["multi_department_impacts"]},
            {"WTR", "RDS"},
        )
        self.assertEqual(
            next(
                item for item in state["multi_department_impacts"]
                if item["department_code"] == "WTR"
            )["source"],
            "official_category",
        )
        primary_impact = next(
            item for item in state["multi_department_impacts"]
            if item["department_code"] == "WTR"
        )
        self.assertEqual(primary_impact["category_code"], "C003")
        self.assertIsNone(primary_impact["evidence"])

    def test_single_department_case_is_not_flagged_as_multi_department(self):
        result = self.valid_model_result()
        result["impacts"] = [result["impacts"][0]]
        result["dependencies"] = []
        state = self.run_agent_with(result)
        self.assertEqual(state["multi_department_detection_status"], "completed")
        self.assertFalse(state["is_multi_department"])
        self.assertEqual(len(state["multi_department_impacts"]), 1)


if __name__ == "__main__":
    unittest.main()
