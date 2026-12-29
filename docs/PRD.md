# PRD Status

The full HackRadar Product Requirements Document v2.0 is the source specification for this repository. This file maps its phases to what is implemented now.

## Current implementation: Phase 0 + Phase 1 (Core MVP)

Implemented:

- Repository structure, environment configuration, Docker Compose (PostgreSQL + PostGIS, Redis, backend), CI workflow.
- Database schema for all PRD core tables with UUID keys, timestamps and indexes; Alembic initial migration.
- Auth: email registration, login, JWT access/refresh, logout, `/auth/me`.
- Student profile: academic profile, interests (including custom), skills with proficiency levels and self-reported flag, learning goals, recommendation preferences, profile completion, JSON export.
- Events: listing, search, filters, sorting, pagination, detail by id or slug, nearby search (radius presets), upcoming, deadline buckets, categories, sources and verification evidence on detail, report listing.
- Saved events.
- Direct official registration: click tracking, destination domain/platform detection, registration profile with explicit field approval, capability reporting (Level 1 only, honest about unsupported autofill).
- Recommendation engine: weighted, explainable scoring; separate eligibility evaluation; recommendation types; feedback adjustments; new-user cold start from onboarding profile.
- Web app: landing, signup, login, onboarding wizard, discover dashboard, explore (search, filters, nearby), event detail (match breakdown, explanations, registration, feedback, report), Deadline Radar, saved, profile editor, notifications.
- Tests: 24 backend tests covering auth, profile, events, recommendations, registrations.

## Next phases

| Phase | Scope |
|---|---|
| 2 | Discovery engine: source registry, adapters (Devfolio, Unstop, HackerEarth, Devpost, MLH, Codeforces, ...), extraction, normalization, deduplication, link/date validation, verification, admin dashboard |
| 3 | Recommendation improvements: location map (PostGIS + OSM), saved-event reminders, personalisation refinements |
| 4 | Android app (Kotlin, Compose), push notifications, offline saved cache, Celery workers for reminders |
| 5 | Team Finder, organizer dashboard, registration autofill where permitted, organizer integrations |
| 6 | Security audit, performance testing, staging validation, production launch, docs |

## Known gaps in Phase 1

- Email verification, password recovery and Google OAuth are not wired (no mail/OAuth provider yet).
- The explore map view is not built; nearby search uses a list with radius presets.
- No admin/organizer UI or endpoints yet; tables exist.
- Notifications are listed and markable as read, but no reminders/workers are scheduled yet.
- Account deletion endpoint is not built (profile export is).
- Seed events are sample data for local development only.
