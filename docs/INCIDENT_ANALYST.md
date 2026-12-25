# AI Incident Analyst

Open **Dashboard → Incidents** and select an incident linked to an API. Choose **Analyze checks** or **Refresh analysis**, then expand **Monitor checks**. Compare the suggested causes against the samples before taking action. Responders can refresh a snapshot. Viewers can read a saved report.

## What happens during an incident

1. A new alert starts a background analysis after the timeline event is written. The dashboard also calls `POST /api/organizations/:orgId/incidents/:id/analysis` on demand. It requires the incident acknowledgement permission and allows six requests per user per minute per server.
2. The backend selects up to 30 recent API checks from 15 minutes before the trigger through resolution or the current time. It computes failure counts and nearest-rank p95 from available timings. A long incident can push early samples out of the window.
3. With both `GEMINI_API_KEY` and `GEMINI_MODEL` set in the backend environment, Gemini receives severity, status, trigger category, times, response codes, durations and error categories. Choose a model ID that supports structured JSON. Restart the backend after editing the environment. Raw descriptions, endpoint URLs, headers, response bodies and raw errors are excluded. External application logs are not collected.
4. Zod checks the summary, possible causes and next steps. Missing configuration selects local rules. A provider error, invalid output or a 12-second timeout selects a labeled fallback. Empty evidence skips the provider.
5. PostgreSQL stores the latest report in incidents.analysis as JSONB. The incident detail GET returns it. Concurrent changes can reject a stale write. Reopen the incident to retrieve its latest state. Background work runs in process and has no durable retry queue.

## Reproduce the demo

Follow the root setup. For an existing managed database, review the additive migration in `backend/prisma/migrations/20261225000000_incident_analysis` before deploying. Use a disposable empty local PostgreSQL database for the following PowerShell commands from the backend directory. The demo leaves synthetic records there.

```powershell
$env:DATABASE_URL = "postgresql://USER:PASSWORD@127.0.0.1:5432/pulseops_demo"
$env:PULSEOPS_TEST_DB = "disposable"
npx prisma db push
npm run build
npm run test:run -- incidentAnalyst
node demo.cjs
```

The demo starts an ephemeral Express listener, creates authenticated requests, refreshes each report, reads it back, checks persistence and verifies cross-organization denial. The screenshots use the production Next.js build with simulated login and API responses populated from the local demo reports.

| Scenario | Observed result | Screenshot |
| --- | --- | --- |
| HTTP 503 | Three failures in five checks | [Gateway failure](downtime.png) |
| Slow responses | Five successful checks, p95 of 2,740 ms | [Latency](latency.png) |
| DNS failure | Three failed lookups in five checks | [DNS](dns.png) |

## Verification and limits

Both builds passed. All 35 frontend tests and all 171 backend tests passed, including six analyst tests. The revised service tests exercise current interfaces with mocked persistence and external providers. A separate local browser test checked report generation and persistence against PostgreSQL. Live Gemini requests and a scheduler-driven end-to-end outage remain untested.

## Portfolio evidence

- Built an incident triage panel in Next.js and an Express endpoint that stores structured troubleshooting reports in PostgreSQL.
- Tested HTTP 503, slow-response and DNS incidents against PostgreSQL and verified organization isolation. Validated the Gemini adapter with mocked responses.

Relevant skills include TypeScript, React, REST APIs, Prisma, PostgreSQL, structured output validation and integration testing.
