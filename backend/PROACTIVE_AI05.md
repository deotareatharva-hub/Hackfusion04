# PROACTIVE AI05 — Predictive Intelligence

## Live and historical data policy

- Current open grievance counts, SLA deadlines, priority and officer workload are read from live GrievSathi database records.
- Historical trend, recurrence, resolution benchmark and workload forecasts use only privacy-eligible records whose \`data_origin\` is explicitly approved as real production history.
- Approved provenance values are \`LIVE_PRODUCTION\`, \`VERIFIED_REAL_IMPORT\`, \`REAL_PRODUCTION\`, and \`PRODUCTION\`. Unknown, legacy, synthetic, demo, mock, fixture, sample and seed records are excluded.
- Synthetic and unverified records are not deleted by this policy. They remain stored for traceability/development but are not used in production dashboards, predictions or AI historical retrieval.
- When no verified real history exists, historical forecasts, recurrence and bottleneck metrics are unavailable. Live grievance, SLA and officer metrics continue to work.
- History-based metrics also require minimum sample sizes and date coverage; insufficient evidence remains unavailable rather than being estimated from demo data.

## Predictive behavior

- Snapshots category SLA at grievance submission so later category-master edits do not silently change existing deadlines.
- Scores active cases using live elapsed SLA time and historical department/category breach rates only when the cohort contains at least eight completed, privacy-eligible, verified-real cases.
- Detects repeated category/locality reports in 30- and 90-day windows only from verified-real history.
- Workload demand and completions use trailing-365-day verified-real history; live active grievances and active officer counts are measured separately.
- Persists idempotent alert events and sends in-app notifications to department administrators/officers. Pending human-review cases notify system administrators.

## Risk score interpretation

The 0–100 score is a deterministic prioritisation index, not a probability or ML prediction. It combines live deadline pressure with a historical breach signal only when the relevant verified-real history cohort is sufficiently large. An overdue case is labelled breached. Small cohorts are marked limited history.

## Scheduler configuration

Set the same random secret in the Render backend environment and GitHub Actions repository secret: \`PREDICTIVE_JOB_SECRET\`.

Also set GitHub Actions secret \`PREDICTIVE_API_BASE_URL\` to the Render API origin, for example \`https://your-service.onrender.com\`.

The scheduled workflow calls \`POST /api/internal/predictive/run\` twice per hour using the \`X-Predictive-Job-Key\` header. It can also be triggered manually with \`workflow_dispatch\`.

No n8n, paid model API, or additional Python package is required.
