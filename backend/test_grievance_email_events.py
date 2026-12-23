import os
import unittest
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import patch

from app.services.grievance_email_events import (
    build_grievance_status_event,
    build_grievance_submission_event,
    queue_grievance_submission_email_event,
    queue_grievance_status_email_event,
)


class FakeDB:
    def begin_nested(self):
        from contextlib import nullcontext
        return nullcontext()


class BrokenQueryDB:
    def query(self, *_args, **_kwargs):
        raise RuntimeError("database lookup unavailable")


class GrievanceEmailEventTests(unittest.TestCase):
    def setUp(self):
        self.citizen = SimpleNamespace(
            full_name="Test Citizen",
            email="citizen@example.com",
        )
        self.grievance = SimpleNamespace(
            id=123,
            title="Water pipeline leakage",
            priority="high",
            status="submitted",
            created_at=datetime(2026, 12, 23, 10, 0, tzinfo=timezone.utc),
            updated_at=datetime(2026, 12, 23, 10, 5, tzinfo=timezone.utc),
            sla_days_snapshot=3,
            sla_due_at=datetime(2026, 12, 26, 10, 0, tzinfo=timezone.utc),
            requires_human_review=False,
            is_sensitive=False,
            identity_hiding=False,
            citizen_id=10,
        )
        self.category = SimpleNamespace(
            category="Water Supply",
            subcategory="Pipeline leakage",
            responsible_department="Water Supply Department",
        )

    def test_normal_submission_event_contains_tracking_and_sla(self):
        with patch.dict(os.environ, {"FRONTEND_ORIGINS": "https://grievsathi.example"}):
            event_type, data = build_grievance_submission_event(
                self.grievance, self.citizen, self.category
            )

        self.assertEqual(event_type, "grievance.created")
        self.assertEqual(data["recipient"]["email"], "citizen@example.com")
        self.assertEqual(data["grievance"]["reference"], "GRV-000123")
        self.assertEqual(data["grievance"]["category_name"], "Water Supply / Pipeline leakage")
        self.assertEqual(data["grievance"]["department_name"], "Water Supply Department")
        self.assertEqual(data["grievance"]["sla_days"], 3)
        self.assertEqual(
            data["tracking_url"],
            "https://grievsathi.example/citizen/grievances/123",
        )
        self.assertNotIn("description", data["grievance"])
        self.assertNotIn("location", data["grievance"])

    def test_sensitive_human_review_event_hides_private_fields(self):
        self.grievance.requires_human_review = True
        self.grievance.is_sensitive = True

        event_type, data = build_grievance_submission_event(
            self.grievance, self.citizen, self.category
        )

        self.assertEqual(event_type, "grievance.human_review_required")
        self.assertEqual(data["grievance"]["title"], "Confidential grievance")
        self.assertIsNone(data["grievance"]["category_name"])
        self.assertIsNone(data["grievance"]["department_name"])
        self.assertIsNone(data["grievance"]["sla_days"])
        self.assertTrue(data["grievance"]["sensitive"])

    def test_status_event_contains_only_reference_and_status_transition(self):
        event_type, data = build_grievance_status_event(
            self.grievance, self.citizen, "assigned", "in_progress"
        )

        self.assertEqual(event_type, "grievance.status_changed")
        self.assertEqual(data["status_update"]["previous_status"], "assigned")
        self.assertEqual(data["status_update"]["current_status"], "in_progress")
        self.assertEqual(data["status_update"]["current_status_label"], "Work in progress")
        self.assertNotIn("description", data["grievance"])
        self.assertNotIn("location", data["grievance"])

    def test_queue_failure_does_not_raise_or_block_submission(self):
        with patch(
            "app.services.grievance_email_events.queue_automation_event",
            side_effect=RuntimeError("encryption key unavailable"),
        ):
            result = queue_grievance_submission_email_event(
                FakeDB(), self.grievance, self.citizen, self.category
            )

        self.assertIsNone(result)

    def test_status_lookup_failure_does_not_raise_or_block_transition(self):
        result = queue_grievance_status_email_event(
            BrokenQueryDB(), self.grievance, "assigned", "in_progress"
        )
        self.assertIsNone(result)


if __name__ == "__main__":
    unittest.main()
