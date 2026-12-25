# PulseOps on Render

This patch includes the Incident Analyst changes plus the missing initial PostgreSQL migration. Extract at the repository root on a review branch. Review the diff, especially if you have local edits. Check that Git lists both backend/prisma/migrations/0_init/migration.sql and backend/prisma/migrations/20261225000000_incident_analysis/migration.sql.

## Check the existing database before deployment

The old migration history begins with ALTER TABLE users. A new empty database fails with P3018 / 42P01. The new 0_init migration supplies the tables and types that existed before that change. It must only execute on an empty database.

- **New, empty database with no failed migrations** — use the configured start command. All five migrations should apply. A second startup should report no pending migrations.
- **Populated database** — take a backup and test on a restored copy first. From backend, run `npx prisma migrate status`. Compare the live schema to the previous release's schema.prisma (before the analysis field) with `npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel PATH_TO_PREVIOUS_SCHEMA --exit-code`. Use the project’s pinned Prisma 6 CLI. If the diff is empty and all three October migrations are already recorded as successful, record the baseline once with `npx prisma migrate resolve --applied 0_init` before the first updated startup. Only the analysis migration should run. If history or schema differs, reconcile that difference first. Do not run the initial SQL against existing tables.
- **Failed migration already recorded** — inspect the exact database and migration logs. If the first ALTER TABLE failed solely because users was absent, and the database contains no application objects or partial changes, mark that specific failed attempt rolled back with `npx prisma migrate resolve --rolled-back 20261023000000_add_user_token_version` before deploying the corrected history. Never mark a partially applied change complete. Do not reset the production database.
- **Unreachable database** — verify the database still exists and is available, and check the API's DATABASE_URL binding in Render. SQL changes cannot repair a disconnected or expired instance.

## Service settings

Use the existing linked services and check their actual dashboard settings against render.yaml. Both auto-deploy triggers remain off. A ZIP alone does not update GitHub or Render. Deploy the reviewed backend commit first, then the frontend.

| Service | Root | Build | Start | Health |
| --- | --- | --- | --- | --- |
| API | backend | npm ci --include=dev && npx prisma generate && npm run build | npx prisma migrate deploy && npm start | /api/health |
| Web | frontend | npm ci --include=dev && npm run build | npx next start -H 0.0.0.0 -p "$PORT" | /login |

Set BACKEND_ORIGIN to the public API origin without /api before the web build. NEXT_PUBLIC_API_URL is /api so the browser uses the Next.js proxy. Set FRONTEND_URL to the exact public web origin on the backend. Keep credentials on the backend. Gemini is optional. Set GEMINI_API_KEY and GEMINI_MODEL only if you want external analysis.

Check /api/health directly on the API and through the web origin. Both should return 200 and JSON with database connected. A 200 login page alone only verifies web rendering. Test sign-in with a test account before announcing availability.

## Local verification

Clean installs and production builds passed with Node 24.24.0. Tested fresh migrations, repeat deployment, a simulated upgrade from the three October migrations with a retained organization, and an empty Prisma schema diff. Direct API health, proxied health and login returned 200. A deliberately empty local sign-in request returned the expected validation error. The incident demo passed HTTP 503, latency and DNS cases. The revised backend suite passed all 171 tests. All 35 frontend tests passed. A local Chromium session over HTTPS verified signup, login, dashboard reload, session rotation, incident analysis, ticket messages, logout, password reset and email verification. The recovery checks used a disposable PostgreSQL database without sending real email.

References: [Prisma baselining](https://www.prisma.io/docs/orm/prisma-migrate/workflows/baselining) · [Render service configuration](https://render.com/docs/blueprint-spec) · [Render free instance limits](https://render.com/docs/free)
