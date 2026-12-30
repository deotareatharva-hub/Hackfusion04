# Extension 05 — Silent Citizens and Poor Connectivity

## Implemented backend behaviour

- Citizen-owned drafts are stored in PostgreSQL and can be listed, resumed, updated and deleted.
- The browser should also persist form data and pending submission payloads in IndexedDB so they survive refreshes and connectivity loss.
- The grievance create endpoint accepts an `Idempotency-Key`. The database unique constraint maps one citizen/key pair to one grievance. A retry with the same payload returns the original grievance; the same key with different content returns HTTP 409.
- Existing human-review information requests retain their current workflow. Each new request gets a response deadline, reminder thresholds and audit metadata.
- The protected follow-up scheduler creates in-app reminders, queues email events through the existing encrypted automation outbox, and marks overdue or urgent unanswered requests for human attention.
- The scheduler never changes a grievance to resolved, closed or accepted because a citizen did not reply.

## Periodic n8n schedule

Configure the existing n8n workflow to call this endpoint every 15 minutes:

`POST {BACKEND_BASE_URL}/api/internal/automation-events/citizen-followups/run`

Header:

`X-GrievSathi-Secret: {{$env.N8N_WEBHOOK_SECRET}}`

This uses the same secret as the existing automation receipt/retry endpoints. The endpoint dispatches due outbox events through the existing n8n integration.

The email workflow should handle:

- `citizen.response_reminder`
- `citizen.response_overdue`

Use `recipient`, `grievance`, `request`, `reminder` and `attention` from the event data. A message delivery is not evidence that the citizen read or accepted anything.

## Default timings

- First reminder: 24 hours after request.
- Second reminder: 48 hours after request.
- Citizen response deadline: 72 hours after request.
- Urgent P0/P1 request: flag for human attention when the first reminder becomes due.
- Any unanswered request: flag for human attention when its deadline passes.

Environment variables:
- `CITIZEN_FIRST_REMINDER_HOURS` (default 24)
- `CITIZEN_SECOND_REMINDER_HOURS` (default 48)
- `CITIZEN_RESPONSE_DEADLINE_HOURS` (default 72)

Keep the deadline greater than the reminder thresholds.

## Offline retry contract

The browser must persist the submission payload and generated idempotency key in IndexedDB before attempting the request. On reconnect, retry the exact payload with the exact same key. Never create a new key on retry. The server's unique constraint is the final duplicate-prevention guard.

Photos should be uploaded after the grievance is created using the existing attachment endpoint. Keep any photo upload retry state separate from the grievance-create key so an attachment retry cannot create a second grievance.
