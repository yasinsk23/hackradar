# Database

PostgreSQL (with PostGIS planned) is the target database. SQLite is supported for local development and tests. All primary keys are UUIDs. Timestamps are stored in UTC (`DateTime(timezone=True)`).

Migrations use Alembic (`backend/migrations`). Initial migration: `d57a750d897d_initial_schema.py`.

```bash
cd backend
.venv/Scripts/python.exe -m alembic upgrade head
```

## Tables

### Identity and profile
| Table | Key columns |
|---|---|
| `users` | id, email (unique), full_name, password_hash, avatar_url, role, email_verified, is_active, created_at, updated_at |
| `user_profiles` | user_id (PK, FK), college_name, degree, department, academic_year, graduation_year, city, state, country, latitude, longitude, preferred_radius_km, profile_visibility, github_url, portfolio_url, previous_hackathons, completed_projects, custom_interests (JSON), preferred_formats, preferred_categories, preferred_levels, free_only, preferred_team_mode, preferred_max_duration_days, updated_at |
| `skills` | id, name (unique), category |
| `student_skills` | id, user_id, skill_id, proficiency (1–5), years_experience, projects, experience_verified (always false for self-reported), updated_at; unique(user_id, skill_id) |
| `interests` | id, name (unique), category |
| `user_interests` | user_id, interest_id (composite PK) |
| `learning_goals` | id, name (unique) |
| `student_learning_goals` | user_id, goal_id (composite PK) |

### Events
| Table | Key columns |
|---|---|
| `events` | id, title, slug (unique), description, organizer_name, organizer_website, event_type, format, status, verification_status, registration_status, registration_url, official_website, registration_start, registration_deadline, event_start, event_end, timezone, venue_name, city, state, country, latitude, longitude, registration_fee, currency, prize_pool, prize_currency, min_team_size, max_team_size, eligibility (text), eligibility_rules (JSON), required_skills (JSON), preferred_skills (JSON), experience_level, learning_outcomes (JSON), banner_url, discovered_at, last_verified_at, last_updated_at, deleted_at |
| `event_category_defs` | id, slug (unique), name |
| `event_categories` | event_id, category_id (composite PK) |
| `event_sources` | id, event_id, source_name, source_event_id, source_url, source_type, raw_data (JSON), first_seen_at, last_seen_at |
| `event_verifications` | id, event_id, verification_type, verification_status, evidence_url, evidence_summary, confidence_score, verified_at |
| `event_change_logs` | id, event_id, changed_field, old_value, new_value, changed_at |
| `source_scans` | id, source_name, started_at, completed_at, status, events_discovered, events_updated, events_rejected, error_message |

`eligibility_rules` keys (all optional): `degrees`, `states`, `countries`, `min_graduation_year`, `max_graduation_year`, `min_age`, `max_age`, `team_required`.

### Engagement
| Table | Key columns |
|---|---|
| `saved_events` | user_id, event_id (composite PK), saved_at |
| `recommendation_history` | id, user_id, event_id, match_score, score_breakdown (JSON), recommendation_type, created_at |
| `recommendation_feedback` | id, user_id, event_id, feedback_type, created_at |
| `notifications` | id, user_id, event_id, notification_type, title, body, is_read, scheduled_at, sent_at, created_at |
| `registration_profiles` | id, user_id (unique), approved_profile_fields (JSON), consent_updated_at |
| `registration_clicks` | id, user_id, event_id, destination_domain, clicked_at |
| `device_tokens` | id, user_id, device_type, token (unique), created_at |

### Community and moderation (tables ready, endpoints come later)
| Table | Key columns |
|---|---|
| `organizers` | id, user_id, organization_name, official_website, verification_status, created_at |
| `team_requests` | id, event_id, created_by, title, required_skills, team_size, description, status, created_at |
| `team_memberships` | id, team_request_id, user_id, status, created_at |
| `moderation_reports` | id, reporter_id, event_id, reason, status, created_at |
| `admin_audit_logs` | id, admin_id, action, target_type, target_id, created_at |

## Indexes

- Unique: `users.email`, `skills.name`, `interests.name`, `learning_goals.name`, `events.slug`, `event_category_defs.slug`, `device_tokens.token`, `student_skills(user_id, skill_id)`.
- B-tree: `events.event_start`, `events.registration_deadline`, `events.city`, `events.state`, `events.event_type`, `events.format`, `events.status`, `events.registration_status`, `events.discovered_at`, foreign-key columns.
- Planned for PostgreSQL: GIN indexes on `events.required_skills`, full-text search (`to_tsvector`) and `pg_trgm` for fuzzy search; PostGIS GiST index on a `geography(Point)` column.

## Notes

- SQLite stores timestamps without timezone. The API always writes UTC; the web client treats timezone-less values as UTC.
- Soft deletion uses `events.deleted_at`; event detail and lists exclude deleted and non-published rows.
- Automated backups are part of managed PostgreSQL deployment (see `DEPLOYMENT.md`).
