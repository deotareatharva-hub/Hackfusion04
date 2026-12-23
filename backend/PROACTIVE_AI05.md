# PROACTIVE AI05 — Predictive Intelligence

## What it does

- Snapshots category SLA at grievance submission so later category-master edits do not silently change existing deadlines.
- Scores active cases using elapsed SLA time and historical department/category breach rates.
- Uses historical breach rates only when a cohort contains at least eight completed, privacy-eligible cases.
- Detects repeated category/locality reports in 30- and 90-day windows, including resolved cases. This is distinct from short-window duplicate/incident clustering.
- Persists idempotent alert events and sends in-app notifications to department administrators/officers. Pending human-review cases notify system administrators.
- Exposes department-admin and system-admin dashboard APIs.

## Risk score interpretation

The 0–100 score is a deterministic prioritisation index, not a probability or ML prediction. It combines deadline pressure with a historical breach signal only when the relevant history cohort is sufficiently large. An overdue case is labelled breached. Small cohorts are marked limited history.

The dashboard warns when available historical data is synthetic. Do not describe synthetic-demo statistics as measured government performance.

## Scheduler configuration

Set the same random secret in the Render backend environment and GitHub Actions repository secret: PREDICTIVE_JOB_SECRET.

Also set GitHub Actions secret PREDICTIVE_API_BASE_URL to the Render API origin, for example https://your-service.onrender.com.

The scheduled workflow calls POST /api/internal/predictive/run twice per hour using the X-Predictive-Job-Key header. It can also be triggered manually with workflow_dispatch.

No n8n, paid model API, or additional Python package is required.
