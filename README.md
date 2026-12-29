# HackRadar

**Discover opportunities. Build your future.**

HackRadar is a student opportunity discovery and intelligence platform. It helps students find hackathons, technical festivals, coding competitions, workshops and bootcamps that match their skills, interests, goals and location. Every recommendation shows a match score and a plain-language explanation.

This repository contains **Phase 0 + Phase 1 (Core MVP)** of the PRD:

- **Web app** (`apps/web`): Next.js 16, TypeScript, Tailwind CSS, TanStack Query, React Hook Form, Zod.
- **Backend** (`backend`): Python FastAPI, SQLAlchemy 2, PostgreSQL (SQLite for local dev), Alembic migrations.
- **Recommendation engine**: explainable weighted scoring with separate eligibility checks.
- **Docs** (`docs/`): architecture, database, API, security, deployment.

Not in this phase: automated event discovery adapters, verification pipeline, notifications delivery workers, Android app, Team Finder, organizer/admin dashboards, registration autofill. The database tables for these modules already exist so later phases can build on them.

## Quick start (local development)

Requirements: Node.js 20+, Python 3.12+.

### 1. Backend

```bash
cd backend
py -m venv .venv                 # Windows; on macOS/Linux: python3 -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt
copy ..\.env.example .env        # optional; defaults work for SQLite
.venv/Scripts/python.exe scripts/seed.py
.venv/Scripts/python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

- API: http://localhost:8000/api/v1
- Swagger UI: http://localhost:8000/docs
- Health: http://localhost:8000/health

The backend creates `backend/hackradar.db` (SQLite) in development. Seed data adds the interest/skill/goal taxonomy, 14 **sample** events and a demo student:

- Email: `student@hackradar.dev`
- Password: `DemoPass123!`

> The seeded events are sample development data. They are not real listings. Production events must come from the discovery engine or verified submissions.

### 2. Web app

```bash
cd apps/web
npm install
npm run dev
```

Open http://localhost:3000. The app uses `NEXT_PUBLIC_API_URL` (default `http://localhost:8000/api/v1`).

### PostgreSQL with Docker

```bash
docker compose up --build
```

This starts PostgreSQL 16 with PostGIS, Redis 7 and the backend container (runs `alembic upgrade head` on start). Set `DATABASE_URL=postgresql+psycopg://hackradar:hackradar@localhost:5432/hackradar` when running the backend outside Docker.

## Tests

```bash
cd backend
.venv/Scripts/python.exe -m pytest        # 24 tests: auth, profile, events, recommendations, registrations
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
    migrations/             Alembic migration (initial schema)
    scripts/seed.py         Development seed data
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

## License

MIT. See `LICENSE`.
