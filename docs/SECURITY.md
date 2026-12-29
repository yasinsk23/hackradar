# Security and Privacy

This phase implements the MVP foundation. Items marked **planned** are required before production launch (PRD Phase 6).

## Implemented

- **Passwords**: Argon2id via `argon2-cffi`. Minimum length 8 enforced by registration schema.
- **Tokens**: JWT HS256 with `type` claim separating access (60 min) and refresh (30 days) tokens. Refresh tokens cannot be used as access tokens and vice versa.
- **Secrets**: environment-based configuration (`JWT_SECRET`, `DATABASE_URL`, ...). No secrets in frontend code; the web app receives only `NEXT_PUBLIC_API_URL`.
- **CORS**: allow-list from `CORS_ORIGINS`.
- **Input validation**: Pydantic schemas on every endpoint. Invalid values return `422`.
- **SQL injection**: all queries use SQLAlchemy parameter binding.
- **Data minimisation**: profile fields are optional; `profile_visibility` defaults to `private`; location is only requested when the user clicks "Use my current location".
- **Registration safety**: registration profiles store only fields the user explicitly approved. HackRadar never collects passwords or OTPs, never bypasses CAPTCHA, and never claims a user is registered from a click. The note in the click response says so explicitly.
- **Untrusted external content**: event text is rendered as plain text (no HTML injection). Outbound links use `rel="noopener noreferrer nofollow"` and `target="_blank"`.
- **Reporting**: learners can report suspicious listings (`POST /events/{id}/report`).
- **Soft delete**: events are never physically removed by the API.
- **Self-reported skills**: `experience_verified` is always `false` for student-entered skills.

## Planned before production

- Email verification and password recovery flows.
- Google OAuth (OIDC) and token revocation (Redis deny-list) on logout/password change.
- Rate limiting on auth, feedback, click and report endpoints.
- CSRF strategy if cookie-based sessions are added; CSP headers, HSTS, secure cookies.
- SSRF protection in the discovery fetch layer (host allow-list, blocked private IP ranges).
- Upload validation for organizer banners (type/size scan, object storage).
- Admin and organizer role flows with full audit logging (`admin_audit_logs`).
- Encryption at rest (managed database), secrets manager, restricted access to sensitive fields.
- Account deletion and full data export endpoints (profile JSON export already exists client-side).
- Background job retries, dead-letter handling and delivery logs for notifications.

## Legal and privacy (India DPDP Act readiness)

Before launch: publish privacy notice and terms of service, document retention periods, provide consent withdrawal, data correction and deletion, and a grievance contact. Obtain legal review for younger users. Design keeps data minimisation and explicit consent as defaults.

## Reporting a vulnerability

Do not open a public issue for security problems. Contact the maintainers privately with steps to reproduce.
