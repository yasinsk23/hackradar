# Deployment

## Environments

Keep separate **development**, **staging** and **production** configurations. Use environment variables for every secret and URL.

## Local

See `README.md`:
- Backend on SQLite: `uvicorn app.main:app --host 127.0.0.1 --port 8000`
- Web: `npm run dev` in `apps/web`
- Or Docker: `docker compose up --build` (PostgreSQL 16 + PostGIS, Redis 7, backend container running migrations).

## Production target

| Component | Target |
|---|---|
| Web | Vercel or any Node host (`npm run build && npm start`) |
| API | Render / Fly / any container host from `backend/Dockerfile` |
| Database | Managed PostgreSQL with PostGIS; `DATABASE_URL=postgresql+psycopg://...` |
| Cache / queues | Managed Redis (`REDIS_URL`) |
| Storage | S3-compatible object storage for banners (planned) |
| Monitoring | Sentry (errors), Prometheus + Grafana (metrics) — planned |
| CI/CD | GitHub Actions (`.github/workflows/ci.yml`: backend tests, web typecheck + build) |

## Backend environment variables

| Variable | Notes |
|---|---|
| `ENVIRONMENT` | `development` / `staging` / `production` |
| `DATABASE_URL` | `postgresql+psycopg://user:pass@host:5432/db` in deployed environments |
| `REDIS_URL` | For background workers and caching (Phase 4) |
| `JWT_SECRET` | Long random string (32+ bytes); never commit |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Default 60 |
| `REFRESH_TOKEN_EXPIRE_DAYS` | Default 30 |
| `CORS_ORIGINS` | Comma-separated web origins |
| `AUTO_CREATE_SCHEMA` | `true` for local SQLite; set `false` in production and run Alembic |

## Migrations

Run before starting a new backend release:

```bash
alembic upgrade head
```

The backend Dockerfile runs this automatically. Review and test migrations on staging first. Take a database backup before production migrations.

## Web environment variables

| Variable | Notes |
|---|---|
| `NEXT_PUBLIC_API_URL` | Public base URL of the API, e.g. `https://api.hackradar.example/api/v1` |

## Production checklist (Phase 6)

- [ ] Strong `JWT_SECRET`; secrets in a secrets manager
- [ ] `AUTO_CREATE_SCHEMA=false`; migrations tested
- [ ] HTTPS everywhere; HSTS; CSP; secure CORS origins
- [ ] Rate limiting on auth and write endpoints
- [ ] Automated database backups and restore test
- [ ] Sentry, Prometheus/Grafana, uptime checks
- [ ] Load test: API p95 < 500 ms, homepage LCP < 2.5 s
- [ ] Privacy policy, terms, grievance contact published
- [ ] Seed/sample data disabled; only verified event sources
- [ ] Android release preparation (Phase 4)
