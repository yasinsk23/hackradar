# HackRadar

**Discover opportunities. Build your future.**

HackRadar is a student opportunity discovery and intelligence platform. It helps students find hackathons, technical festivals, coding competitions, workshops and bootcamps that match their skills, interests, goals and location. Every recommendation shows a match score and a plain-language explanation.

This repository contains **Phase 0, Phase 1 (Core MVP) and the Phase 2 discovery engine** of the PRD:

- **Web app** (`apps/web`): Next.js 16, TypeScript, Tailwind CSS, TanStack Query, React Hook Form, Zod.
- **Backend** (`backend`): Python FastAPI, SQLAlchemy 2, PostgreSQL (SQLite for local dev), Alembic migrations.
- **Live discovery** (`backend/app/discovery`): adapters for Devpost, Devfolio, Major League Hacking (MLH) and Codeforces, with normalization, de-duplication, registration link checks, change logs and automatic refresh.
- **Recommendation engine**: explainable weighted scoring with separate eligibility checks.
- **Docs** (`docs/`): architecture, database, API, security, deployment.

**Live site**: https://hackradar-na0yr6.freebuff.site — Next.js + Worker API on Cloudflare Workers, with D1 storage (see [Deploy on Cloudflare](#deploy-on-cloudflare)).

Not built yet: admin/organizer dashboard for discovery, notifications delivery workers, Android app, Team Finder, registration autofill. The database tables for these modules already exist so later phases can build on them.

## Quick start (local development)

Requirements: Node.js 20+, Python 3.12+.

### 1. Backend

```bash
cd backend
py -m venv .venv                 # Windows; on macOS/Linux: python3 -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt
copy ..\.env.example .env        # optional; defaults work for SQLite
.venv/Scripts/python.exe scripts/seed.py
.venv/Scripts/python.exe scripts/discover.py
.venv/Scripts/python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

- API: http://localhost:8000/api/v1
- Swagger UI: http://localhost:8000/docs
- Health: http://localhost:8000/health

The backend creates `backend/hackradar.db` (SQLite) in development.

- `scripts/seed.py` adds the interest/skill/goal taxonomy and a demo student. Login: `student@hackradar.dev` / `DemoPass123!`.
- `scripts/discover.py` loads **real, live** opportunities from public sources: Devpost, Devfolio, Major League Hacking (MLH) and Codeforces. It also removes any old sample rows. Each listing is normalized, de-duplicated, and its registration link is checked. The result is stored as `official_link_checked` (link answers) or `needs_review` (link blocked or failed).

Useful discovery options (run from `backend/`):

```bash
.venv/Scripts/python.exe scripts/discover.py --source devpost --source codeforces
.venv/Scripts/python.exe scripts/discover.py --no-link-checks
```

The API also refreshes live events in a background thread: on startup, then every 60 minutes. Set `DISCOVERY_AUTO_REFRESH=false`, `DISCOVERY_INTERVAL_MINUTES`, `DISCOVERY_LINK_CHECKS` or `DISCOVERY_MAX_LINK_CHECKS` in `.env` to change this. Only the demo student is seed data. Event listings always come from the live sources.

### 2. Web app

```bash
cd apps/web
npm install
npm run dev
```

Open http://localhost:3000. The app uses `NEXT_PUBLIC_API_URL` (default `http://localhost:8000/api/v1`).

For the Cloudflare setup (the deployed app), the API is the same-origin Worker route `/api/v1`. In local `next dev` that route runs on local D1 through `initOpenNextCloudflareForDev` (`freebuff.wrangler.jsonc`). Set `NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1` to use the Python backend instead.

### PostgreSQL with Docker

```bash
docker compose up --build
```

This starts PostgreSQL 16 with PostGIS, Redis 7 and the backend container (runs `alembic upgrade head` on start). Set `DATABASE_URL=postgresql+psycopg://hackradar:hackradar@localhost:5432/hackradar` when running the backend outside Docker.

## Tests

```bash
cd backend
.venv/Scripts/python.exe -m pytest        # 34 tests: auth, profile, events, recommendations, registrations, discovery
```

## Repository structure

```
hackradar/
  apps/web/                 Next.js web application
  backend/
    app/
      api/v1/               REST endpoints
      models/               SQLAlchemy models (all PRD core tables)
      schemas/              Pydantic request/response models
      services/             Serializers
      recommendations/      Explainable scoring engine
      discovery/            Live source adapters + ingestion pipeline
    migrations/             Alembic migration (initial schema)
    scripts/seed.py         Taxonomy + demo student (no sample events)
    scripts/discover.py     Live discovery from real sources
    tests/                  Pytest suite
  docs/                     ARCHITECTURE, DATABASE, API, SECURITY, DEPLOYMENT
  .github/workflows/ci.yml  CI: backend tests + web typecheck/build
  docker-compose.yml
  .env.example
```

## Implemented API (v1)

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me` |
| Profile | `GET/PUT /users/profile`, `GET/PUT /users/skills`, `GET/PUT /users/interests`, `GET/PUT /users/learning-goals`, `GET/PUT /users/recommendation-preferences` |
| Saved | `GET /users/saved-events`, `POST/DELETE /users/saved-events/{id}` |
| Events | `GET /events`, `GET /events/{id-or-slug}`, `GET /events/recommended`, `GET /events/nearby`, `GET /events/upcoming`, `GET /events/deadlines`, `GET /events/categories`, `GET /events/{id}/match`, `GET /events/{id}/eligibility`, `GET /events/{id}/history`, `POST /events/{id}/report` |
| Recommendations | `POST /recommendations/feedback` |
| Registration | `POST /registrations/{event_id}/click`, `GET/PUT /registrations/profile`, `GET /registrations/{event_id}/capabilities` |
| Notifications | `GET /notifications`, `PATCH /notifications/{id}/read` |
| Meta | `GET /meta/taxonomy` |

See `docs/API.md` for details.

## Matching engine

```
M = 0.25·I + 0.25·S + 0.15·L + 0.10·X + 0.10·E + 0.10·G + 0.05·P
```

- **I** interest alignment, **S** skill compatibility, **L** learning potential, **X** experience suitability, **E** eligibility match, **G** location and availability, **P** event preferences.
- All factors are normalized 0–100. The final score is 0–100.
- Mandatory eligibility rules are evaluated **separately**. A failing event is excluded from recommendations; unknown requirements are labelled `unknown`, never assumed to match.
- Online events get the full location factor and are not ranked by distance.
- Feedback (`interested`, `not_interested`, `too_difficult`, ...) adjusts later rankings; ignored events are never treated as disliked.
- New users get recommendations from their onboarding profile only; no interaction history is needed.

## Deploy on Cloudflare

The deployed site runs fully on Cloudflare, hosted with Freebuff Sites (site ID `09111bec-1da0-41ad-990c-012d549a8fe4`, stored in `site.json`).

- **API**: `apps/web/app/api/v1/[...path]/route.ts` ports all REST endpoints to a Cloudflare Worker. Code is in `apps/web/lib/server/`: `router.ts` (routes), `d1.ts`/`db.ts` (D1 binding, schema and taxonomy seed), `auth.ts` (PBKDF2 passwords + HS256 JWT), `engine.ts` (matching), `discovery.ts` (live Devpost/Devfolio/MLH/Codeforces refresh), `serializers.ts`.
- **Storage**: Cloudflare D1 binding `DB`. Tables and taxonomy are created on the first request. Demo login: `student@hackradar.dev` / `DemoPass123!`.
- **Reminders**: web push is replaced by foreground browser alerts. Due reminders become notifications; the service worker shows them while the app is open and alerts are enabled.
- **Next.js version**: pinned to `16.4.1`. Next `16.5.3` makes OpenNext 1.20.12 build a Worker whose manifest inlining fails at runtime (`e is not defined`).
- **Local Worker test**: `cd apps/web && npx wrangler dev --config freebuff.wrangler.jsonc --port 8787`.
- **Smoke test**: `node scripts/smoke_cloudflare.mjs <base-url>` checks auth, profile, events, matching, saved events, reminders and registration flow.
- **Build and deploy**: site files `apps/web/freebuff.*`, `apps/web/.gitignore` and `apps/web/freebuff-sites-build/` (build output, not committed) come from Freebuff Sites `prepare_next`. Root `deploy.json` points the Publish button to the same build output; regenerate it when `manifest.json` changes.

The Python FastAPI backend in `backend/` stays as the reference implementation and for local development with PostgreSQL.

## License

MIT. See `LICENSE`.
