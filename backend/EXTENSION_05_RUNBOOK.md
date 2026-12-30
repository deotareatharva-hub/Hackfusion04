# Extension 05 — Silent Citizens and Poor Connectivity

## Implemented backend behaviour

- The browser continuously saves draft fields and attached photo files in IndexedDB so they survive refreshes and connectivity loss on the same device/browser.
- The explicit **Save draft** action also synchronises the structured draft fields to PostgreSQL, allowing the citizen to resume the report after signing in on another device. Draft photo binaries remain local until the grievance is submitted; they are not copied into server draft JSON.
- PostgreSQL drafts are citizen-owned and can be listed, resumed, updated and deleted through authenticated endpoints.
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

The backend route and outbox event names are wired in code. The recurring Schedule Trigger and the two email-template branches still need to be added to the existing n8n workflow and published before email reminders are actually delivered. In-app reminders and human-attention flags are created when the scheduler endpoint runs.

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

## Demo checklist

### Connectivity-loss submission

1. Open the citizen form and enter a report with a photo.
2. In browser developer tools, set network to Offline before pressing Submit.
3. Confirm the wizard reports that the submission is saved locally and pending sync.
4. Restore network access. The online event/periodic retry sends the queued payload with the original `Idempotency-Key`.
5. Confirm the citizen sees one grievance reference and that retrying the same queued entry returns that same grievance.
6. In PostgreSQL, verify one `submission_attempts` row for the citizen/key pair and one linked `grievances` row.

### Silent citizen

1. Submit a grievance and, as System Admin, request additional information.
2. Leave the citizen response unanswered.
3. For a demo environment, set `CITIZEN_FIRST_REMINDER_HOURS=1`, `CITIZEN_SECOND_REMINDER_HOURS=2`, and `CITIZEN_RESPONSE_DEADLINE_HOURS=3` before creating the request.
4. Trigger the protected scheduler endpoint from n8n (or an authenticated test request) after each threshold.
5. Show the citizen reminder and the System Admin Silent citizens and follow-up panel.
6. Verify the grievance remains in its existing pending-review workflow; no timeout marks it resolved or closed.

## Offline retry contract

The browser must persist the submission payload and generated idempotency key in IndexedDB before attempting the request. On reconnect, retry the exact payload with the exact same key. Never create a new key on retry. The server's unique constraint is the final duplicate-prevention guard.

Photos should be uploaded after the grievance is created using the existing attachment endpoint. Keep any photo upload retry state separate from the grievance-create key so an attachment retry cannot create a second grievance.
