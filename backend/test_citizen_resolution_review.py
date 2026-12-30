import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from pydantic import ValidationError

from app.routes import workflow_routes


class CitizenResolutionReviewTests(unittest.TestCase):
    def setUp(self):
        self.db = MagicMock()
        self.citizen = SimpleNamespace(id=41, role="citizen")
        self.grievance = SimpleNamespace(
            id=77, citizen_id=41, department_id=6, status="awaiting_citizen"
        )
        self.resolution = SimpleNamespace(
            id=99,
            grievance_id=77,
            assigned_officer_id=52,
            status="awaiting_citizen",
            resolution_message="The reported pipe has been repaired.",
            citizen_feedback=None,
            citizen_rating=None,
            citizen_rework_note=None,
            citizen_rework_requested_at=None,
            citizen_rework_requested_by_user_id=None,
            citizen_rework_count=0,
            start_at="started",
            completed_at="completed",
            completed_by_user_id=52,
            department_approved_at="approved",
            department_approved_by_user_id=62,
            department_review_note="Checked",
            citizen_confirmed_at=None,
            citizen_confirmed_by_user_id=None,
        )

    def common_patches(self):
        return (
            patch.object(workflow_routes, "_get_grievance", return_value=self.grievance),
            patch.object(workflow_routes, "_get_resolution", return_value=self.resolution),
            patch.object(workflow_routes, "_notify_grievance_citizens"),
            patch.object(workflow_routes, "_notify"),
            patch.object(workflow_routes, "_notify_department_admins"),
            patch.object(workflow_routes, "queue_grievance_status_email_event", return_value=None),
            patch.object(workflow_routes, "_resolution_payload", return_value={"id": self.resolution.id}),
        )

    def test_confirm_resolution_saves_rating_and_feedback(self):
        patches = self.common_patches()
        with patches[0], patches[1], patches[2], patches[3], patches[4], patches[5], patches[6]:
            result = workflow_routes.confirm_resolution(
                77,
                workflow_routes.ConfirmResolutionRequest(rating=5, feedback="The repair is good."),
                self.db,
                self.citizen,
                None,
            )
        self.assertEqual(result["id"], 99)
        self.assertEqual(self.resolution.citizen_rating, 5)
        self.assertEqual(self.resolution.citizen_feedback, "The repair is good.")
        self.assertEqual(self.resolution.status, "resolved")
        self.assertEqual(self.grievance.status, "resolved")
        self.db.commit.assert_called_once()

    def test_confirmation_rejects_rating_outside_one_to_five(self):
        with self.assertRaises(ValidationError):
            workflow_routes.ConfirmResolutionRequest(rating=6)

    def test_citizen_can_request_additional_work_and_task_returns_to_assigned_queue(self):
        patches = self.common_patches()
        with patches[0], patches[1], patches[2], patches[3], patches[4], patches[5], patches[6], \
                patch.object(workflow_routes, "escalate_grievance", return_value=None):
            result = workflow_routes.request_resolution_rework(
                77,
                workflow_routes.RequestResolutionReworkRequest(
                    reason="The leak is still visible near the school."
                ),
                self.db,
                self.citizen,
                None,
            )
        self.assertEqual(result["id"], 99)
        self.assertEqual(self.resolution.status, "assigned")
        self.assertEqual(self.grievance.status, "assigned")
        self.assertEqual(self.resolution.citizen_rework_note, "The leak is still visible near the school.")
        self.assertEqual(self.resolution.citizen_rework_requested_by_user_id, self.citizen.id)
        self.assertEqual(self.resolution.citizen_rework_count, 1)
        self.assertIsNone(self.resolution.resolution_message)

    def test_duplicate_dispute_is_rejected_after_first_rework_request(self):
        patches = self.common_patches()
        with patches[0], patches[1], patches[2], patches[3], patches[4], patches[5], patches[6], \
                patch.object(workflow_routes, "escalate_grievance", return_value=None):
            workflow_routes.request_resolution_rework(
                77,
                workflow_routes.RequestResolutionReworkRequest(
                    reason="The leak is still visible near the school."
                ),
                self.db,
                self.citizen,
                None,
            )
            with self.assertRaises(Exception) as raised:
                workflow_routes.request_resolution_rework(
                    77,
                    workflow_routes.RequestResolutionReworkRequest(
                        reason="The same dispute was submitted again."
                    ),
                    self.db,
                    self.citizen,
                    None,
                )
        self.assertEqual(getattr(raised.exception, "status_code", None), 409)
        self.assertEqual(self.resolution.citizen_rework_count, 1)
        self.db.commit.assert_called_once()

        self.assertIsNone(self.resolution.start_at)
        self.assertIsNone(self.resolution.completed_at)
        self.assertIsNone(self.resolution.department_approved_at)
        self.db.commit.assert_called_once()

    def test_rework_request_requires_a_meaningful_reason(self):
        with self.assertRaises(ValidationError):
            workflow_routes.RequestResolutionReworkRequest(reason="no")

    def test_rework_request_rejects_whitespace_only_reason(self):
        patches = self.common_patches()
        with patches[0], patches[1], patches[2], patches[3], patches[4], patches[5], patches[6]:
            with self.assertRaises(Exception) as raised:
                workflow_routes.request_resolution_rework(
                    77,
                    workflow_routes.RequestResolutionReworkRequest(reason="       "),
                    self.db,
                    self.citizen,
                    None,
                )
        self.assertEqual(getattr(raised.exception, "status_code", None), 422)
        self.db.commit.assert_not_called()

    def test_rework_request_is_rejected_when_department_has_not_approved(self):
        self.resolution.status = "awaiting_department"
        with (
            patch.object(workflow_routes, "_get_grievance", return_value=self.grievance),
            patch.object(workflow_routes, "_get_resolution", return_value=self.resolution),
        ):
            with self.assertRaises(Exception) as raised:
                workflow_routes.request_resolution_rework(
                    77,
                    workflow_routes.RequestResolutionReworkRequest(
                        reason="The work remains incomplete."
                    ),
                    self.db,
                    self.citizen,
                    None,
                )
        self.assertEqual(getattr(raised.exception, "status_code", None), 409)
        self.db.commit.assert_not_called()


if __name__ == "__main__":
    unittest.main()
