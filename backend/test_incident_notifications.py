import unittest
from unittest.mock import MagicMock

from app.models.grievance import Grievance
from app.models.incident import IncidentGrievance
from app.services.incident_notifications import notify_incident_citizens
from app.models.workflow import Notification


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


if __name__ == "__main__":
    unittest.main()
