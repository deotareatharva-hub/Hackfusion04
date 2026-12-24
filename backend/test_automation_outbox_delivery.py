import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from app.services.automation_outbox import (
    MAX_DISPATCH_ATTEMPTS,
    apply_delivery_receipt,
    reconcile_stale_automation_events,
    retry_delay_for_attempt,
)


class FakeQuery:
    def __init__(self, rows):
        self.rows = rows

    def filter(self, *_args, **_kwargs):
        return self

    def limit(self, _count):
        return self

    def all(self):
        return self.rows


class FakeDB:
    def __init__(self, rows):
        self.rows = rows

    def query(self, *_args, **_kwargs):
        return FakeQuery(self.rows)


class AutomationOutboxDeliveryTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 24, 10, 0, tzinfo=timezone.utc)
        self.event = SimpleNamespace(
            status="dispatched",
            attempt_count=1,
            delivery_attempt_id="11111111-1111-4111-8111-111111111111",
            delivered_at=None,
            dispatched_at=self.now,
            next_attempt_at=None,
            last_error=None,
        )

    def test_sent_receipt_confirms_delivery(self):
        applied = apply_delivery_receipt(
            self.event, "sent", self.event.delivery_attempt_id, now=self.now
        )
        self.assertTrue(applied)
        self.assertEqual(self.event.status, "delivered")
        self.assertEqual(self.event.delivered_at, self.now)
        self.assertIsNone(self.event.next_attempt_at)
        self.assertIsNone(self.event.last_error)

    def test_failed_receipt_schedules_backoff_retry(self):
        applied = apply_delivery_receipt(
            self.event,
            "failed",
            self.event.delivery_attempt_id,
            "SMTP connection timed out",
            self.now,
        )
        self.assertTrue(applied)
        self.assertEqual(self.event.status, "pending")
        self.assertEqual(self.event.next_attempt_at, self.now + timedelta(seconds=60))
        self.assertEqual(self.event.last_error, "SMTP connection timed out")

    def test_retry_delay_uses_bounded_backoff(self):
        self.assertEqual(retry_delay_for_attempt(1), timedelta(seconds=60))
        self.assertEqual(retry_delay_for_attempt(2), timedelta(seconds=300))
        self.assertEqual(retry_delay_for_attempt(3), timedelta(seconds=900))
        self.assertEqual(retry_delay_for_attempt(99), timedelta(seconds=3600))

    def test_max_attempts_marks_event_failed(self):
        self.event.attempt_count = MAX_DISPATCH_ATTEMPTS
        apply_delivery_receipt(
            self.event, "failed", self.event.delivery_attempt_id, "SMTP unavailable", self.now
        )
        self.assertEqual(self.event.status, "failed")
        self.assertIsNone(self.event.next_attempt_at)

    def test_late_failure_does_not_undo_confirmed_delivery(self):
        self.event.status = "delivered"
        self.event.delivered_at = self.now
        applied = apply_delivery_receipt(
            self.event,
            "failed",
            self.event.delivery_attempt_id,
            "late timeout",
            self.now + timedelta(minutes=1),
        )
        self.assertFalse(applied)
        self.assertEqual(self.event.status, "delivered")
        self.assertEqual(self.event.delivered_at, self.now)

    def test_receipt_from_old_attempt_is_ignored(self):
        old_attempt = "22222222-2222-4222-8222-222222222222"
        applied = apply_delivery_receipt(
            self.event, "sent", old_attempt, now=self.now
        )
        self.assertFalse(applied)
        self.assertEqual(self.event.status, "dispatched")

    def test_stale_dispatch_is_marked_unknown_not_blindly_resent(self):
        stale = SimpleNamespace(
            status="dispatched",
            next_attempt_at=self.now - timedelta(minutes=1),
            last_error=None,
        )
        count = reconcile_stale_automation_events(FakeDB([stale]), now=self.now)
        self.assertEqual(count, 1)
        self.assertEqual(stale.status, "delivery_unknown")
        self.assertIsNone(stale.next_attempt_at)
        self.assertIn("No n8n email-delivery receipt", stale.last_error)


if __name__ == "__main__":
    unittest.main()
