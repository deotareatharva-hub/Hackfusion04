# GrievSathi AI Observability

GrievSathi uses the Langfuse Python SDK (OpenTelemetry-based) to trace the
existing citizen grievance submission workflow. Tracing is fail-open: if
Langfuse credentials are absent or the service is unavailable, grievance
processing continues without observability.

## Configure Langfuse

1. Create a Langfuse Cloud project at https://cloud.langfuse.com.
2. Open the project's settings and create a project API key pair.
3. Add the following environment variables to the Render backend service:

   - `LANGFUSE_ENABLED=true`
   - `LANGFUSE_PUBLIC_KEY=<project public key>`
   - `LANGFUSE_SECRET_KEY=<project secret key>`
   - `LANGFUSE_BASE_URL=https://cloud.langfuse.com`
   - `LANGFUSE_PROJECT_ID=<project ID from the Langfuse project URL/settings>`

4. Deploy the backend after installing the updated `backend/requirement.txt`.
5. Submit a real grievance and inspect the new `grievance-submission` trace
   in the Langfuse project.

For a self-hosted Langfuse instance, set `LANGFUSE_BASE_URL` to that instance's
base URL. Keep the public and secret keys in Render environment variables only;
never commit them to GitHub or put them in frontend variables.

## What is traced

A submission trace contains nested observations for:

- Civic relevance guardrail
- Historical RAG retrieval (including safe case references and similarity values)
- Intake agent
- Gemini generation and Groq fallback generation, when invoked
- Category matcher
- Policy agent and its structured decision
- Incident detection and grouping
- Grievance submission notification event
- Final submission outcome (status, category, department, human-review flag)
- Live policy JSON updates and CSV snapshot validation/activation (version and row counts)
- Department task creation, dependency changes, assignment, progress, approvals, rework and transfers
- Department transfer-loop escalation decisions and dependent-task release counts
- Field-verification outcomes (photo availability, visual assessment enums, warning counts and human-review flag)
- Grievance escalation transitions and scheduled SLA escalation counts
- Predictive analysis aggregates (active cases, risk levels, recurrence and alert counts)
- n8n webhook/email dispatch (delivery attempt metadata; existing receipt spans remain in place)

The manual-category path also traces its historical retrieval and policy check.

## Privacy controls

Trace payloads intentionally omit citizen names, user IDs, phone numbers,
addresses, raw complaint title/description, extracted personal fields, retrieved
complaint excerpts, and resolution text. Only lengths, non-sensitive category
codes, policy flags, confidence, provider/model labels, safe historical case
references, and workflow outcomes are recorded.

Do not add raw grievance text, citizen identifiers, officer identifiers, credentials, tokens,
uploaded image bytes, EXIF GPS coordinates, exact photo timestamps, free-text transfer/rework
reasons, unredacted provider prompts, or visual descriptions to Langfuse observations.
Operation spans use allowlisted numeric IDs/counts and fixed workflow enums only. Field
verification traces record whether before/after photos exist and the assessment enums/counts;
the persisted evidence report remains in the application database for authorized reviewers.

## Trace references and judge access

When `LANGFUSE_PROJECT_ID` is configured, the trace ID and an internal
Langfuse dashboard URL are stored in the existing grievance
`ai_review_data.observability` JSON object. No database migration is required.
This URL requires authorized Langfuse project access; it is not a public URL.

For a hackathon judge link, first inspect the trace in Langfuse and verify its
payload contains no personal information. Then use Langfuse's trace-sharing
control to create a share link for that sanitized trace. Do not enable
workspace-wide public access or share traces before checking their contents.

## Tests

Run from the backend directory:

```bash
python -m unittest test_observability.py test_pipeline_orchestration.py
```

Langfuse is optional for local development and tests. Without project keys,
the observability helpers are no-ops.
