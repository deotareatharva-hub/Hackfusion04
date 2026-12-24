import unittest
from types import SimpleNamespace
from unittest.mock import patch

from app.services import observability


class ObservabilityTests(unittest.TestCase):
    def test_disabled_observability_is_a_noop(self):
        with patch.object(observability, "_get_client", return_value=None):
            with observability.observe_step("test-step") as observation:
                self.assertIsNone(observation)

    def test_submission_trace_input_excludes_citizen_text_and_location(self):
        payload = SimpleNamespace(
            title="Broken electricity pole near my home",
            description="My phone number is 9999999999 and my address is ...",
            location="Private residential address",
            category_code="ELEC01",
            urgency="high",
        )
        safe = observability._safe_submission_input(payload)
        serialized = repr(safe)
        self.assertNotIn("Broken electricity pole", serialized)
        self.assertNotIn("9999999999", serialized)
        self.assertNotIn("Private residential address", serialized)
        self.assertEqual(safe["category_code"], "ELEC01")
        self.assertEqual(safe["title_length"], len(payload.title))

    def test_trace_decorator_preserves_endpoint_result_when_disabled(self):
        @observability.trace_grievance_submission
        def endpoint(grievance_data=None):
            return SimpleNamespace(
                id=123,
                status="submitted",
                category_code="ELEC01",
                department_id=4,
                requires_human_review=False,
            )

        with patch.object(observability, "_get_client", return_value=None):
            result = endpoint(grievance_data=SimpleNamespace(title="x", description="y"))
        self.assertEqual(result.id, 123)
        self.assertEqual(result.status, "submitted")


if __name__ == "__main__":
    unittest.main()
