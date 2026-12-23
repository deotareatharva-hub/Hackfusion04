import unittest
from unittest.mock import MagicMock

from app.models.grievance import Grievance
from app.models.incident import IncidentGrievance
from app.services.incident_notifications import notify_incident_citizens
from app.models.workflow import Notification
from app.routes import incident_routes


class IncidentNotificationFanoutTests(unittest.TestCase):
    def test_each_recipient_gets_a_notification_for_each_own_grievance(self):
        db = MagicMock()

        linked_query = MagicMock()
        linked_query.join.return_value.filter.return_value.all.return_value = [
            (101, 1),
            (102, 2),
        ]

        supporters_for_101 = MagicMock()
        supporters_for_101.filter.return_value.all.return_value = [(2,), (2,)]
        supporters_for_102 = MagicMock()
        supporters_for_102.filter.return_value.all.return_value = [(1,), (3,)]

        db.query.side_effect = [
            linked_query,
            supporters_for_101,
            supporters_for_102,
        ]

        result = notify_incident_citizens(
            db=db,
            incident_id=501,
            notification_type="status",
            title="Incident update",
            message="The repair team has started work.",
        )

        notifications = [
            call.args[0]
            for call in db.add.call_args_list
            if isinstance(call.args[0], Notification)
        ]
        delivered = {(item.user_id, item.grievance_id) for item in notifications}

        # Citizen 1 owns #101 and supports #102; citizen 2 supports #101 and
        # owns #102; citizen 3 supports #102. Each grievance has its own update.
        self.assertEqual(
            delivered,
            {(1, 101), (2, 101), (2, 102), (1, 102), (3, 102)},
        )
        self.assertEqual(result["grievance_count"], 2)
        self.assertEqual(result["notification_count"], 5)
        self.assertTrue(all("grievance #" in item.message.lower() for item in notifications))

    def test_duplicate_supporter_rows_are_deduplicated_per_grievance(self):
        db = MagicMock()
        linked_query = MagicMock()
        linked_query.join.return_value.filter.return_value.all.return_value = [(101, 1)]
        supporters = MagicMock()
        supporters.filter.return_value.all.return_value = [(1,), (2,), (2,)]
        db.query.side_effect = [linked_query, supporters]

        result = notify_incident_citizens(db, 501, "status", "Update", "Road repairs started.")

        notifications = [
            call.args[0]
            for call in db.add.call_args_list
            if isinstance(call.args[0], Notification)
        ]
        self.assertEqual({item.user_id for item in notifications}, {1, 2})
        self.assertEqual(result["notification_count"], 2)



class IncidentUpdateRouteTests(unittest.TestCase):
    def test_incident_update_notifies_every_linked_grievance(self):
        db = MagicMock()
        incident = type("IncidentRecord", (), {
            "id": 501,
            "incident_code": "INC-TEST501",
            "department_id": 4,
            "status": "open",
        })()
        incident_query = MagicMock()
        incident_query.filter.return_value.first.return_value = incident
        link_query = MagicMock()
        link_query.filter.return_value.count.return_value = 3
        db.query.side_effect = [incident_query, link_query]

        data = type("UpdateRequest", (), {
            "title": "Repair work started",
            "message": "The repair team has started work at the reported location.",
            "status": "investigating",
        })()
        actor = type("AdminUser", (), {"id": 900, "role": "system_admin"})()

        with unittest.mock.patch(
            "app.routes.incident_routes.notify_incident_citizens",
            return_value={"incident_id": 501, "grievance_count": 3, "notification_count": 5},
        ) as fanout:
            result = incident_routes.publish_incident_update(501, data, db, actor)

        self.assertEqual(result["status"], "investigating")
        self.assertEqual(result["affected_grievance_count"], 3)
        self.assertEqual(result["notification_count"], 5)
        self.assertFalse(result["individual_grievance_statuses_changed"])
        self.assertEqual(incident.status, "investigating")
        fanout.assert_called_once()
        event = db.add.call_args.args[0]
        self.assertEqual(event.event_type, "incident_status_changed")
        self.assertEqual(event.incident_id, 501)
        db.commit.assert_called_once()

    def test_citizen_cannot_publish_incident_updates(self):
        from fastapi import HTTPException

        db = MagicMock()
        incident = type("IncidentRecord", (), {
            "id": 501,
            "incident_code": "INC-TEST501",
            "department_id": 4,
            "status": "open",
        })()
        db.query.return_value.filter.return_value.first.return_value = incident
        actor = type("CitizenUser", (), {"id": 10, "role": "citizen"})()
        data = type("UpdateRequest", (), {
            "title": "Update",
            "message": "A status update message.",
            "status": None,
        })()

        with self.assertRaises(HTTPException) as raised:
            incident_routes.publish_incident_update(501, data, db, actor)

        self.assertEqual(raised.exception.status_code, 403)
        db.commit.assert_not_called()


if __name__ == "__main__":
    unittest.main()
