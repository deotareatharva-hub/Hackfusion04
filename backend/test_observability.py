import unittest
from contextlib import contextmanager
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


    def test_trace_operation_uses_allowlisted_inputs_and_outputs(self):
        captured = {}

        @contextmanager
        def fake_observe_step(name, **kwargs):
            captured["name"] = name
            captured["input"] = kwargs.get("input_data")
            class Observation:
                def update(self, **values):
                    captured.update(values)
            yield Observation()

        payload = SimpleNamespace(
            to_department_id=7,
            reason="private transfer reason",
            completion_note="citizen address and phone number",
        )

        @observability.trace_operation("department-coordination.task-transfer")
        def transfer(task_id, data, current_user):
            return {
                "status": "transferred",
                "task_id": task_id,
                "reason": "private reason must not be traced",
                "title": "private task title must not be traced",
            }

        with patch.object(observability, "observe_step", fake_observe_step):
            result = transfer(42, payload, SimpleNamespace(id=999, full_name="Private Officer"))

        self.assertEqual(result["task_id"], 42)
        self.assertEqual(captured["name"], "department-coordination.task-transfer")
        self.assertEqual(captured["input"]["task_id"], 42)
        self.assertEqual(captured["input"]["to_department_id"], 7)
        self.assertNotIn("reason", repr(captured["input"]))
        self.assertNotIn("completion_note", repr(captured["input"]))
        self.assertNotIn("Private Officer", repr(captured))
        traced_output = captured["output"]
        self.assertEqual(traced_output["status"], "transferred")
        self.assertEqual(traced_output["task_id"], 42)
        self.assertNotIn("reason", repr(traced_output))
        self.assertNotIn("title", repr(traced_output))

    def test_trace_operation_records_error_type_without_exception_message(self):
        captured = {}

        @contextmanager
        def fake_observe_step(name, **kwargs):
            class Observation:
                def update(self, **values):
                    captured.update(values)
            yield Observation()

        @observability.trace_operation("test.safe-error")
        def fail():
            raise RuntimeError("private complaint text must never be traced")

        with patch.object(observability, "observe_step", fake_observe_step):
            with self.assertRaises(RuntimeError):
                fail()

        self.assertEqual(captured["output"]["status"], "failed")
        self.assertEqual(captured["output"]["error_type"], "RuntimeError")
        self.assertNotIn("private complaint text", repr(captured))


if __name__ == "__main__":
    unittest.main()
