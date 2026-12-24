# PulseOps

PulseOps is an incident and operations dashboard for monitoring services, managing incidents and alerts, and coordinating on-call response. The project is a Next.js frontend with an Express, TypeScript, and Prisma API backed by PostgreSQL.

[Render deployment and database upgrade checks](docs/RENDER.md)
 
## AI Incident Analyst

[Setup, architecture, screenshots and reproducible tests](docs/INCIDENT_ANALYST.md) · [Dashboard preview](docs/downtime.png)

Open a linked incident to inspect monitor evidence, possible causes and troubleshooting steps. Local rules work without credentials. To enable Gemini, configure GEMINI_API_KEY and GEMINI_MODEL on the backend.

## Project layout

- `frontend/` — Next.js web application
- `backend/` — Express API, Prisma schema, and database migrations
- `docker-compose.yml` — local development services
- `docker-compose.prod.yml` — container deployment example
- `docs/` — product, architecture, security, and testing notes

## Requirements

- Node.js 20 or newer
- npm
- PostgreSQL
- Redis is optional for local development features that use it

## Run locally

### 1. Configure the backend

```powershell
Copy-Item backend/.env.example backend/.env
```

Edit `backend/.env` and set at least `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `WEBHOOK_HMAC_SECRET`, and `FRONTEND_URL`. Use unique random values for secrets. Add provider credentials only when enabling the matching integration. Never commit `.env` files or put backend secrets in frontend variables.

### 2. Configure the frontend

```powershell
Copy-Item frontend/.env.example frontend/.env.local
```

Set `NEXT_PUBLIC_API_URL` to the backend API URL (for local development, `http://localhost:5000/api`). OAuth client IDs may be configured when those sign-in providers are enabled. Values prefixed with `NEXT_PUBLIC_` are included in browser code and must never contain secrets.

### 3. Prepare the database

Create a PostgreSQL database, make sure `DATABASE_URL` points to it, then run:

```powershell
cd backend
npm ci
npx prisma generate
npx prisma db push
```

`prisma db push` is intended for local development. Use reviewed Prisma migrations for production databases.

### 4. Start the API and frontend

In one terminal:

```powershell
cd backend
npm run dev
```

In another terminal:

```powershell
cd frontend
npm ci
npm run dev
```

The API listens on port `5000` by default and the frontend uses port `3000`. Check `http://localhost:5000/api/health` for API health. In development, API docs are available at `http://localhost:5000/api/docs`.

## Tests and builds

Run commands from the relevant app directory:

```powershell
# Backend
cd backend
npm run build
npm run test:run

# Frontend
cd frontend
npm run build
npm run test:run
```

## Deployment and secrets

The frontend and API can be deployed as separate Render web services from this repository. Set each service's root directory to `frontend` or `backend`, configure the required environment variables in Render, and point the API CORS `FRONTEND_URL` to the deployed frontend origin. Configure OAuth callback URLs to match the deployed API configuration. Store database connection strings and private provider keys in the backend service's environment settings; do not commit them or expose them through `NEXT_PUBLIC_*` variables.

Render can deploy a private GitHub repository after its GitHub App is connected and granted access to that repository. Free web services can sleep when idle, so expect cold starts; free hosting is intended for demos and development rather than an always-on incident monitoring service. Use a persistent database with backups for data you need to keep.

Before production, review [`docs/SECURITY.md`](docs/SECURITY.md) and [`docs/TEST_PLAN.md`](docs/TEST_PLAN.md). Rotate any credential that was ever committed or shared, even after removing it from the current files. See [backend/INTEGRATIONS.md](backend/INTEGRATIONS.md) for Resend and Twilio setup and safe manual checks.
