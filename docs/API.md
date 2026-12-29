# API Reference

Base URL: `/api/v1` (local: `http://localhost:8000/api/v1`). Interactive docs: `/docs` (Swagger) and `/redoc`.

- JSON requests and responses.
- Auth: `Authorization: Bearer <access_token>`.
- Validation errors return `422` with FastAPI's `detail` array.
- Authentication errors return `401`; role errors return `403`.

## Auth

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/auth/register` | – | `{email, full_name, password}` (password ≥ 8). Returns tokens + user. `409` if email exists. |
| POST | `/auth/login` | – | `{email, password}`. Returns tokens + user. |
| POST | `/auth/refresh` | – | `{refresh_token}`. Returns a new token pair. Access tokens are rejected here. |
| POST | `/auth/logout` | Yes | Stateless: client discards tokens. |
| GET | `/auth/me` | Yes | Current user. |

Token response shape: `{access_token, refresh_token, token_type, user}`.

## Student profile

| Method | Path | Description |
|---|---|---|
| GET | `/users/profile` | Full profile: academic fields, preferences, skills, interests, goals, `completion_percent`. |
| PUT | `/users/profile` | Partial update of academic/location/experience fields. |
| GET | `/users/skills` | List of skills with proficiency label and `experience_verified` (false for self-reported). |
| PUT | `/users/skills` | Replace all skills: `{skills: [{skill_id? , skill_name?, proficiency 1–5, years_experience?, projects?}]}`. Unknown `skill_name` creates a custom skill. |
| GET | `/users/interests` | `{interests: [...], custom_interests: [...]}`. |
| PUT | `/users/interests` | `{interest_ids: [...], custom_interests: [...]}`. |
| GET | `/users/learning-goals` | Selected goals. |
| PUT | `/users/learning-goals` | `{goal_ids: [...]}`. |
| GET/PUT | `/users/recommendation-preferences` | Formats, categories, levels, `free_only`, `preferred_team_mode`, `preferred_max_duration_days`. PUT replaces all fields (send full object). |

## Events

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/events` | Optional | Search and list. Query: `q`, `event_type`, `format`, `category`, `city`, `state`, `country`, `free`, `level`, `sort` (`upcoming`/`deadline`/`newest`), `page`, `page_size` (max 50), `include_past`. Only published events; past events are excluded unless `include_past=true`. |
| GET | `/events/{id-or-slug}` | Optional | Full detail with `sources`, `is_saved`, `match` (when authenticated) and `distance_km`. |
| GET | `/events/recommended` | Yes | Ranked recommendations (`limit` 1–50, optional `recommendation_type`). Excludes not-eligible and excluded-by-feedback events. |
| GET | `/events/nearby` | Optional | `lat`, `lng` (or saved profile location), `radius_km`. Offline/hybrid only, sorted by distance, with `distance_km`. |
| GET | `/events/upcoming` | Optional | Upcoming events by start date. |
| GET | `/events/deadlines` | Optional | Buckets: `closing_today`, `closing_tomorrow`, `closing_in_three_days`, `closing_this_week`, `opening_soon`, `starting_soon`. |
| GET | `/events/categories` | – | Categories with upcoming event counts. |
| GET | `/events/{id}/match` | Yes | Match score breakdown, explanations, eligibility. |
| GET | `/events/{id}/eligibility` | Yes | `{eligibility, reasons}`. |
| GET | `/events/{id}/history` | – | Event change log (latest 50). |
| POST | `/events/{id}/report` | Yes | `{reason}`. Creates a moderation report. |

Match object:

```json
{
  "score": 78.4,
  "breakdown": {
    "interest_alignment": 100, "skill_compatibility": 70.5, "learning_potential": 55,
    "experience_suitability": 70, "eligibility_match": 50, "location_availability": 100, "preferences": 100
  },
  "weights": {"interest_alignment": 0.25, "skill_compatibility": 0.25, "learning_potential": 0.15,
              "experience_suitability": 0.1, "eligibility_match": 0.1, "location_availability": 0.1, "preferences": 0.05},
  "recommendation_type": "best_skill_match",
  "explanations": ["Aligns with your Artificial Intelligence interests.", "Matches your Python, Machine Learning skills."],
  "eligibility": "unknown",
  "eligibility_reasons": ["No structured eligibility rules were published for this event."]
}
```

## Recommendations

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/recommendations/feedback` | Yes | `{event_id, feedback_type}`. Types: `interested`, `not_interested`, `too_difficult`, `too_easy`, `not_relevant`, `not_eligible`, `already_registered`, `incorrect_info`. |

Feedback effects on later rankings: `not_interested`, `not_eligible`, `already_registered` hide the event; `too_difficult`/`too_easy` −15; `not_relevant` −20; `incorrect_info` −25; `interested` +5. Category-level adjustments are capped at ±10.

## Saved events

| Method | Path | Description |
|---|---|---|
| GET | `/users/saved-events` | Saved events, newest first, with match score. |
| POST | `/users/saved-events/{event_id}` | Idempotent save (`201`). |
| DELETE | `/users/saved-events/{event_id}` | Remove from saved. |

## Registration assistance

| Method | Path | Description |
|---|---|---|
| POST | `/registrations/{event_id}/click` | Records an outbound click (event, user, destination domain) and returns the official URL, platform and a note that a click is not a registration. |
| GET | `/registrations/profile` | Saved registration profile and approved fields. |
| PUT | `/registrations/profile` | Stores only fields listed in `approved_fields` and updates `consent_updated_at`. |
| GET | `/registrations/{event_id}/capabilities` | Capability level for this event. Phase 1: Level 1 direct link only; autofill and organizer integrations are `false`. |

## Notifications and metadata

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/notifications` | Yes | Latest 100 notifications; `unread_only=true` optional. |
| PATCH | `/notifications/{id}/read` | Yes | Mark one notification read. |
| GET | `/meta/taxonomy` | – | Interests, skills, learning goals, categories. |
| GET | `/health` | – | `{status, environment}`. |

## Not yet implemented (later phases)

Admin endpoints (`/admin/*`), team finder (`/teams/*`), organizer dashboard, notification preferences/devices, registration autofill authorize, password recovery, OAuth, email verification.
