import unittest
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

from fastapi import HTTPException

from app.models.incident import IncidentGrievance
from app.models.workflow import Notification, Resolution
from app.routes import incident_routes


class IncidentAssignmentRouteTests(unittest.TestCase):
    def _query(self, result):
        query = MagicMock()
        query.filter.return_value.first.return_value = result
        return query

    def test_one_officer_is_assigned_to_all_linked_grievances_once(self):
        db = MagicMock()
        admin = type("DepartmentAdminRecord", (), {
            "user_id": 10,
            "department_id": 4,
        })()
        incident = type("IncidentRecord", (), {
            "id": 501,
            "incident_code": "INC-TEST501",
            "title": "Water supply outage",
            "category_code": "WATER",
            "department_id": 4,
            "location_label": "Ward 3",
            "status": "open",
        })()
        first = type("GrievanceRecord", (), {
            "id": 101,
            "citizen_id": 21,
            "status": "submitted",
            "assigned_officer_id": None,
            "requires_human_review": False,
            "is_sensitive": False,
            "identity_hiding": False,
            "priority": "medium",
        })()
        second = type("GrievanceRecord", (), {
            "id": 102,
            "citizen_id": 22,
            "status": "submitted",
            "assigned_officer_id": None,
            "requires_human_review": False,
            "is_sensitive": False,
            "identity_hiding": False,
            "priority": "high",
        })()
        link_rows = [
            (type("Link", (), {"grievance_id": 101})(), first),
            (type("Link", (), {"grievance_id": 102})(), second),
        ]
        officer = type("OfficerRecord", (), {
            "user_id": 8,
            "department_id": 4,
            "availability_status": "available",
            "activation_pending": False,
        })()
        officer_user = type("UserRecord", (), {
            "id": 8,
            "role": "officer",
            "is_active": True,
            "full_name": "Officer Eight",
            "email": "officer@example.test",
        })()
        department = type("DepartmentRecord", (), {"name": "Water Department"})()

        admin_query = self._query(admin)
        incident_query = self._query(incident)
        link_query = MagicMock()
        link_query.join.return_value.filter.return_value.with_for_update.return_value.all.return_value = link_rows
        resolution_query = MagicMock()
        resolution_query.filter.return_value.all.return_value = []
        officer_query = self._query(officer)
        user_query = self._query(officer_user)
        department_query = self._query(department)
        db.query.side_effect = [
            admin_query,
            incident_query,
            link_query,
            resolution_query,
            officer_query,
            user_query,
            department_query,
        ]

        assignment_event = type("AutomationEvent", (), {"event_id": "event-incident-501"})()
        background_tasks = MagicMock()
        current_user = type("Actor", (), {
            "id": 10,
            "role": "department_admin",
            "full_name": "Department Admin",
        })()

        with patch.object(incident_routes, "queue_grievance_status_email_event", return_value=None) as citizen_email, \
             patch.object(incident_routes, "notify_incident_citizens", return_value={
                 "notification_count": 4,
             }) as citizen_notifications, \
             patch.object(incident_routes, "queue_automation_event", return_value=assignment_event) as assignment_email, \
             patch.object(incident_routes, "dispatch_automation_event") as dispatch:
            result = incident_routes.assign_incident(
                incident_id=501,
                data=incident_routes.IncidentAssignRequest(officer_id=8),
                background_tasks=background_tasks,
                db=db,
                current_user=current_user,
            )

        self.assertTrue(result["success"])
        self.assertEqual(result["assigned_grievance_count"], 2)
        self.assertEqual(result["officer_id"], 8)
        self.assertEqual(result["affected_citizen_notification_count"], 4)
        self.assertEqual(first.assigned_officer_id, 8)
        self.assertEqual(second.assigned_officer_id, 8)
        self.assertEqual(first.status, "assigned")
        self.assertEqual(second.status, "assigned")
        created_resolutions = [
            call.args[0] for call in db.add.call_args_list
            if isinstance(call.args[0], Resolution)
        ]
        self.assertEqual({row.grievance_id for row in created_resolutions}, {101, 102})
        officer_notifications = [
            call.args[0] for call in db.add.call_args_list
            if isinstance(call.args[0], Notification)
        ]
        self.assertEqual(len(officer_notifications), 1)
        self.assertEqual(officer_notifications[0].user_id, 8)
        self.assertEqual(citizen_email.call_count, 2)
        citizen_notifications.assert_called_once()
        assignment_email.assert_called_once()
        self.assertEqual(
            assignment_email.call_args.kwargs["event_type"],
            "grievance.officer_assigned",
        )
        db.commit.assert_called_once()
        self.assertTrue(background_tasks.add_task.called)

    def test_human_review_report_blocks_whole_incident_assignment(self):
        db = MagicMock()
        admin = type("DepartmentAdminRecord", (), {
            "user_id": 10,
            "department_id": 4,
        })()
        incident = type("IncidentRecord", (), {
            "id": 501,
            "department_id": 4,
            "status": "open",
        })()
        grievance = type("GrievanceRecord", (), {
            "id": 101,
            "status": "pending_review",
            "requires_human_review": True,
        })()
        link_rows = [(type("Link", (), {})(), grievance)]
        admin_query = self._query(admin)
        incident_query = self._query(incident)
        link_query = MagicMock()
        link_query.join.return_value.filter.return_value.with_for_update.return_value.all.return_value = link_rows
        db.query.side_effect = [admin_query, incident_query, link_query]

        with self.assertRaises(HTTPException) as context:
            incident_routes.assign_incident(
                incident_id=501,
                data=incident_routes.IncidentAssignRequest(officer_id=8),
                background_tasks=MagicMock(),
                db=db,
                current_user=type("Actor", (), {
                    "id": 10,
                    "role": "department_admin",
                })(),
            )

        self.assertEqual(context.exception.status_code, 409)
        db.commit.assert_not_called()


if __name__ == "__main__":
    unittest.main()
