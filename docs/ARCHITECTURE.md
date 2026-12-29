# Architecture

## Overview

HackRadar is a **modular monolith** in Phase 0–1. One FastAPI backend serves a Next.js web app. Modules are separated by folder so they can be split into services later only if scaling requires it.

```
Clients (Next.js web app, future Android app)
        |
        v
FastAPI /api/v1
  api/v1/         HTTP routers (auth, users, events, recommendations, registrations, notifications, meta)
  deps.py         Auth dependencies (Bearer JWT, roles)
  models/         SQLAlchemy ORM (users, profiles, taxonomy, events, engagement, community)
  schemas/        Pydantic request/response validation
  services/       Serializers between ORM and API models
  recommendations/engine.py   Explainable weighted scoring + eligibility + feedback
  security.py     Argon2id hashing, JWT access/refresh tokens
        |
        v
PostgreSQL (+ PostGIS planned)  /  SQLite for local development
```

## Request flow

1. Web app sends `Authorization: Bearer <access token>`.
2. `deps.get_current_user` decodes the JWT, loads the user, rejects inactive users.
3. On 401 the web client calls `/auth/refresh` once and retries the request.
4. Routers validate input with Pydantic and use `CurrentUser` / `OptionalUser` to personalise responses (match score, saved state).

## Recommendation engine (`app/recommendations/engine.py`)

- `build_student_context(user)` collects skill proficiencies, interests (including custom), learning goals and profile preferences.
- `score_event(event, ctx)` computes seven normalized factors and the weighted score:

  `M = 0.25·I + 0.25·S + 0.15·L + 0.10·X + 0.10·E + 0.10·G + 0.05·P`

- `evaluate_eligibility(event, ctx)` reads structured `eligibility_rules` (`degrees`, `states`, `countries`, `min/max_graduation_year`, `min/max_age`). Missing user data produces `unknown`; failed rules produce `not_eligible` with reasons.
- `GET /events/recommended` excludes `not_eligible` events, applies feedback adjustments, sorts by adjusted score and returns explanations.
- Recommendation types: `high_priority`, `best_skill_match`, `skill_growth`, `stretch`, `nearby`, `general`.

## Location

Events store `latitude`/`longitude`; users store `latitude`/`longitude` and `preferred_radius_km`. Nearby search uses the Haversine formula in Python for now. PostGIS `geography(Point)` columns and spatial indexes are the planned upgrade; the API shape stays the same. Online events are never distance-ranked.

## Auth

- Argon2id password hashes (`argon2-cffi`).
- Short-lived access JWT (60 min) and long-lived refresh JWT (30 days), separated by a `type` claim.
- Roles are stored on `users.role` (`student`, `organizer`, `admin`) with a `require_role` dependency for future admin/organizer endpoints.
- Logout is client-side token discard in this phase; token revocation lists (Redis) are planned.

## Background work (planned)

Celery + Celery Beat with Redis is the chosen stack for scaled discovery scans, revalidation and notifications. Until then, the API runs an in-process discovery refresher thread on startup and every 60 minutes (`app/discovery/pipeline.py`, `DISCOVERY_*` settings), and `scripts/discover.py` can run a scan from the CLI. Tables `source_scans`, `event_change_logs`, `event_verifications` and `notifications` hold the scan records.

## Web app

- Next.js App Router. Public pages: `/` (landing), `/login`, `/signup`, `/onboarding`.
- Authenticated pages under the `(app)` route group: `/discover`, `/explore`, `/events/[slug]`, `/deadlines`, `/saved`, `/profile`, `/notifications`. The group layout guards access and renders `AppShell` (top nav on desktop, bottom tab bar on mobile).
- Server data goes through `lib/api.ts` (typed fetch client, token storage, single-flight refresh).
- React Query caches: `profile`, `recommended`, `deadlines`, `saved`, `events`, `event`, `taxonomy`, `notifications`.
- Business logic (scoring, eligibility, ranking) lives only in the backend.
