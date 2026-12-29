// REST API v1 for HackRadar on Cloudflare Workers + D1.
// Mirrors the FastAPI backend endpoints that the web app uses.

import { createAccessToken, createRefreshToken, decodeToken, getOptionalUser, hashPassword, requireUser, verifyPassword } from "./auth";
import { ensureDatabase } from "./db";
import { HttpError, errorResponse, getDb, json } from "./env";
import { buildStudentContext, evaluateEligibility, feedbackAdjustments, haversineKm, scoreEvent, WEIGHTS, type StudentContext } from "./engine";
import {
  newId,
  nowIso,
  parseDate,
  parseJson,
  type EventRecord,
  type EventRow,
  type NotificationRow,
  type ProfileRow,
  type ReminderRow,
  type UserRow,
} from "./models";
import { maybeRefresh } from "./discovery";
import { eventToOut, isUpcoming, loadEventByIdOrSlug, loadEvents, savedEventIds, studentSkillOut } from "./serializers";
import type { D1Database } from "./d1";

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

async function readBody<T = Record<string, unknown>>(request: Request): Promise<T> {
  try {
    const data = await request.json();
    if (!data || typeof data !== "object") throw new Error("bad body");
    return data as T;
  } catch {
    throw new HttpError(422, "Invalid JSON body");
  }
}

function userOut(user: UserRow) {
  return {
    id: user.id,
    email: user.email,
    full_name: user.full_name,
    avatar_url: user.avatar_url,
    role: user.role,
    email_verified: Boolean(user.email_verified),
    created_at: user.created_at,
  };
}

async function tokenResponse(db: D1Database, user: UserRow, status = 200) {
  const access = await createAccessToken(user.id);
  const refresh = await createRefreshToken(user.id);
  return json({ access_token: access, refresh_token: refresh, token_type: "bearer", user: userOut(user) }, status);
}

async function loadProfile(db: D1Database, userId: string): Promise<ProfileRow | null> {
  return db.prepare("SELECT * FROM user_profiles WHERE user_id = ?").bind(userId).first<ProfileRow>();
}

const FORMAT_OPTIONS = ["online", "offline", "hybrid"];
const LEVEL_OPTIONS = ["beginner", "intermediate", "advanced"];
const FEEDBACK_TYPES = ["interested", "not_interested", "too_difficult", "too_easy", "not_relevant", "not_eligible", "already_registered", "incorrect_info"];

function preferencesOut(profile: ProfileRow) {
  return {
    preferred_formats: parseJson<string[]>(profile.preferred_formats, FORMAT_OPTIONS),
    preferred_categories: parseJson<string[]>(profile.preferred_categories, []),
    preferred_levels: parseJson<string[]>(profile.preferred_levels, LEVEL_OPTIONS),
    free_only: Boolean(profile.free_only),
    preferred_team_mode: profile.preferred_team_mode,
    preferred_max_duration_days: profile.preferred_max_duration_days,
  };
}

async function skillsList(db: D1Database, userId: string) {
  const rows = await db
    .prepare(
      `SELECT ss.id AS id, ss.skill_id AS skill_id, s.name AS skill_name, s.category AS category, ss.proficiency AS proficiency,
              ss.years_experience AS years_experience, ss.projects AS projects, ss.experience_verified AS experience_verified, ss.updated_at AS updated_at
       FROM student_skills ss JOIN skills s ON s.id = ss.skill_id WHERE ss.user_id = ? ORDER BY s.name`,
    )
    .bind(userId)
    .all<{
      id: string; skill_id: string; skill_name: string; category: string; proficiency: number;
      years_experience: number | null; projects: string | null; experience_verified: number; updated_at: string;
    }>();
  return rows.results.map(studentSkillOut);
}

async function profileOut(db: D1Database, user: UserRow) {
  let profile = await loadProfile(db, user.id);
  if (!profile) {
    await db
      .prepare("INSERT OR IGNORE INTO user_profiles (user_id, updated_at) VALUES (?, ?)")
      .bind(user.id, nowIso())
      .run();
    profile = (await loadProfile(db, user.id))!;
  }
  const skills = await skillsList(db, user.id);
  const interests = await db
    .prepare("SELECT i.id AS id, i.name AS name FROM user_interests ui JOIN interests i ON i.id = ui.interest_id WHERE ui.user_id = ? ORDER BY i.name")
    .bind(user.id)
    .all<{ id: string; name: string }>();
  const goals = await db
    .prepare("SELECT g.id AS id, g.name AS name FROM student_learning_goals sg JOIN learning_goals g ON g.id = sg.goal_id WHERE sg.user_id = ? ORDER BY g.name")
    .bind(user.id)
    .all<{ id: string; name: string }>();
  const customInterests = parseJson<string[]>(profile.custom_interests, []);
  const checks = [
    Boolean(profile.college_name),
    Boolean(profile.degree),
    Boolean(profile.academic_year),
    Boolean(profile.graduation_year),
    Boolean(profile.city),
    Boolean(profile.state),
    skills.length > 0,
    interests.results.length > 0 || customInterests.length > 0,
    goals.results.length > 0,
  ];
  return {
    user_id: user.id,
    full_name: user.full_name,
    email: user.email,
    college_name: profile.college_name,
    degree: profile.degree,
    department: profile.department,
    academic_year: profile.academic_year,
    graduation_year: profile.graduation_year,
    city: profile.city,
    state: profile.state,
    country: profile.country,
    latitude: profile.latitude,
    longitude: profile.longitude,
    preferred_radius_km: profile.preferred_radius_km,
    profile_visibility: profile.profile_visibility,
    github_url: profile.github_url,
    portfolio_url: profile.portfolio_url,
    previous_hackathons: profile.previous_hackathons,
    completed_projects: profile.completed_projects,
    custom_interests: customInterests,
    preferences: preferencesOut(profile),
    skills,
    interest_ids: interests.results.map((r) => r.id),
    interest_names: interests.results.map((r) => r.name),
    goal_ids: goals.results.map((r) => r.id),
    goal_names: goals.results.map((r) => r.name),
    completion_percent: Math.round((100 * checks.filter(Boolean).length) / checks.length),
  };
}

async function getEventOr404(db: D1Database, ref: string): Promise<EventRecord> {
  const event = await loadEventByIdOrSlug(db, ref);
  if (!event) throw new HttpError(404, "Event not found");
  return event;
}

function eventDistance(event: EventRecord, profile: ProfileRow | null): number | null {
  if (!profile || profile.latitude === null || profile.longitude === null) return null;
  const row = event.row;
  if (row.latitude === null || row.longitude === null || row.format === "online") return null;
  return haversineKm(profile.latitude, profile.longitude, row.latitude, row.longitude);
}

function serializeNotification(n: NotificationRow) {
  return {
    id: n.id,
    event_id: n.event_id,
    notification_type: n.notification_type,
    title: n.title,
    body: n.body,
    is_read: Boolean(n.is_read),
    scheduled_at: n.scheduled_at,
    sent_at: n.sent_at,
    created_at: n.created_at,
  };
}

function serializeReminder(r: ReminderRow) {
  return {
    id: r.id,
    event_id: r.event_id,
    remind_at: r.remind_at,
    sent_at: r.sent_at,
    created_at: r.created_at,
  };
}

/** Turn due reminders into in-app notifications (shown as browser alerts by the web app). */
async function deliverDueReminders(db: D1Database, userId?: string): Promise<void> {
  const now = nowIso();
  const rows = userId
    ? await db.prepare("SELECT * FROM event_reminders WHERE sent_at IS NULL AND remind_at <= ? AND user_id = ?").bind(now, userId).all<ReminderRow>()
    : await db.prepare("SELECT * FROM event_reminders WHERE sent_at IS NULL AND remind_at <= ?").bind(now).all<ReminderRow>();
  for (const reminder of rows.results) {
    const event = await db.prepare("SELECT id, slug, title, registration_deadline FROM events WHERE id = ?").bind(reminder.event_id).first<{
      id: string; slug: string; title: string; registration_deadline: string | null;
    }>();
    await db.prepare("UPDATE event_reminders SET sent_at = ? WHERE id = ?").bind(now, reminder.id).run();
    if (!event) continue;
    const deadline = parseDate(event.registration_deadline);
    const title = deadline && deadline.getTime() > Date.now() ? `Registration closes soon: ${event.title}` : `Starting soon: ${event.title}`;
    const body = "Open HackRadar to check the deadline and the official registration link.";
    await db
      .prepare(
        "INSERT INTO notifications (id, user_id, event_id, notification_type, title, body, is_read, sent_at, created_at) VALUES (?, ?, ?, 'deadline_reminder', ?, ?, 0, ?, ?)",
      )
      .bind(newId(), reminder.user_id, event.id, title, body, now, now)
      .run();
  }
}

// ---------------------------------------------------------------------------
// Auth + meta + profile routes
// ---------------------------------------------------------------------------

async function handleAuth(request: Request, db: D1Database, method: string, path: string[]) {
  const action = path[1];
  if (method === "POST" && action === "register") {
    const payload = await readBody<{ email?: string; full_name?: string; password?: string }>(request);
    const email = (payload.email ?? "").trim().toLowerCase();
    const fullName = (payload.full_name ?? "").trim();
    const password = payload.password ?? "";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(422, "Enter a valid email address");
    if (fullName.length < 1) throw new HttpError(422, "Enter your name");
    if (password.length < 8) throw new HttpError(422, "Use at least 8 characters");
    const existing = await db.prepare("SELECT id FROM users WHERE lower(email) = ?").bind(email).first<{ id: string }>();
    if (existing) throw new HttpError(409, "An account with this email already exists");
    const now = nowIso();
    const userId = newId();
    const hash = await hashPassword(password);
    await db
      .prepare("INSERT INTO users (id, email, full_name, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, 'student', ?, ?)")
      .bind(userId, email, fullName, hash, now, now)
      .run();
    await db.prepare("INSERT OR IGNORE INTO user_profiles (user_id, updated_at) VALUES (?, ?)").bind(userId, now).run();
    const user = (await db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>())!;
    return tokenResponse(db, user, 201);
  }
  if (method === "POST" && action === "login") {
    const payload = await readBody<{ email?: string; password?: string }>(request);
    const email = (payload.email ?? "").trim().toLowerCase();
    const user = await db.prepare("SELECT * FROM users WHERE lower(email) = ?").bind(email).first<UserRow>();
    if (!user || !(await verifyPassword(payload.password ?? "", user.password_hash))) {
      throw new HttpError(401, "Invalid email or password");
    }
    if (!user.is_active) throw new HttpError(403, "Account is disabled");
    return tokenResponse(db, user);
  }
  if (method === "POST" && action === "refresh") {
    const payload = await readBody<{ refresh_token?: string }>(request);
    const userId = payload.refresh_token ? await decodeToken(payload.refresh_token, "refresh") : null;
    if (!userId) throw new HttpError(401, "Invalid or expired refresh token");
    const user = await db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>();
    if (!user || !user.is_active) throw new HttpError(401, "Account not available");
    return tokenResponse(db, user);
  }
  if (method === "POST" && action === "logout") {
    await requireUser(request, db);
    return json({ detail: "Logged out. Discard your tokens." });
  }
  if (method === "GET" && action === "me") {
    const user = await requireUser(request, db);
    return json(userOut(user));
  }
  throw new HttpError(404, "Not found");
}

async function handleMeta(_request: Request, db: D1Database, method: string, path: string[]) {
  if (method === "GET" && path[1] === "taxonomy") {
    const interests = await db.prepare("SELECT id, name, category FROM interests ORDER BY category, name").all<{ id: string; name: string; category: string }>();
    const skills = await db.prepare("SELECT id, name, category FROM skills ORDER BY category, name").all<{ id: string; name: string; category: string }>();
    const goals = await db.prepare("SELECT id, name FROM learning_goals ORDER BY name").all<{ id: string; name: string }>();
    const categories = await db.prepare("SELECT id, slug, name FROM event_category_defs ORDER BY name").all<{ id: string; slug: string; name: string }>();
    return json({
      interests: interests.results,
      skills: skills.results,
      learning_goals: goals.results.map((g) => ({ id: g.id, name: g.name, category: null })),
      categories: categories.results,
    });
  }
  throw new HttpError(404, "Not found");
}

function optionalNumber(value: unknown, min: number, max: number, label: string): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw new HttpError(422, `${label} is out of range`);
  return n;
}

async function handleUsers(request: Request, db: D1Database, method: string, path: string[]) {
  const user = await requireUser(request, db);
  const section = path[1];

  if (section === "profile") {
    if (method === "GET") return json(await profileOut(db, user));
    if (method === "PUT") {
      const payload = await readBody(request);
      const now = nowIso();
      await db.prepare("INSERT OR IGNORE INTO user_profiles (user_id, updated_at) VALUES (?, ?)").bind(user.id, now).run();
      const textFields = ["college_name", "degree", "department", "city", "state", "country", "github_url", "portfolio_url"];
      const sets: string[] = [];
      const values: unknown[] = [];
      for (const field of textFields) {
        if (field in payload) {
          const raw = payload[field];
          sets.push(`${field} = ?`);
          values.push(raw === null || raw === "" ? null : String(raw).slice(0, 300));
        }
      }
      if ("academic_year" in payload) {
        sets.push("academic_year = ?");
        values.push(optionalNumber(payload.academic_year, 1, 8, "Current year"));
      }
      if ("graduation_year" in payload) {
        sets.push("graduation_year = ?");
        values.push(optionalNumber(payload.graduation_year, 2000, 2100, "Graduation year"));
      }
      if ("latitude" in payload) {
        sets.push("latitude = ?");
        values.push(optionalNumber(payload.latitude, -90, 90, "Latitude"));
      }
      if ("longitude" in payload) {
        sets.push("longitude = ?");
        values.push(optionalNumber(payload.longitude, -180, 180, "Longitude"));
      }
      if ("preferred_radius_km" in payload && payload.preferred_radius_km !== null && payload.preferred_radius_km !== undefined) {
        sets.push("preferred_radius_km = ?");
        values.push(optionalNumber(payload.preferred_radius_km, 1, 5000, "Travel radius"));
      }
      if ("profile_visibility" in payload && payload.profile_visibility !== null) {
        const visibility = String(payload.profile_visibility);
        if (!["private", "organizers", "public"].includes(visibility)) throw new HttpError(422, "Invalid visibility");
        sets.push("profile_visibility = ?");
        values.push(visibility);
      }
      for (const field of ["previous_hackathons", "completed_projects"]) {
        if (field in payload) {
          sets.push(`${field} = ?`);
          values.push(optionalNumber(payload[field], 0, 1000, field) ?? 0);
        }
      }
      if (sets.length) {
        sets.push("updated_at = ?");
        values.push(now, user.id);
        await db.prepare(`UPDATE user_profiles SET ${sets.join(", ")} WHERE user_id = ?`).bind(...values).run();
      }
      return json(await profileOut(db, user));
    }
  }

  if (section === "skills") {
    if (method === "GET") return json(await skillsList(db, user.id));
    if (method === "PUT") {
      const payload = await readBody<{ skills?: Array<{ skill_id?: string; skill_name?: string; proficiency?: number }> }>(request);
      const items = Array.isArray(payload.skills) ? payload.skills : [];
      const now = nowIso();
      const statements = [];
      const seen = new Set<string>();
      for (const item of items) {
        const proficiency = Number(item.proficiency);
        if (!Number.isInteger(proficiency) || proficiency < 1 || proficiency > 5) throw new HttpError(422, "Proficiency must be between 1 and 5");
        let skill: { id: string } | null = null;
        if (item.skill_id) {
          skill = await db.prepare("SELECT id FROM skills WHERE id = ?").bind(item.skill_id).first<{ id: string }>();
        } else if (item.skill_name && item.skill_name.trim()) {
          const name = item.skill_name.trim();
          skill = await db.prepare("SELECT id FROM skills WHERE lower(name) = ?").bind(name.toLowerCase()).first<{ id: string }>();
          if (!skill) {
            const id = newId();
            await db.prepare("INSERT INTO skills (id, name, category) VALUES (?, ?, 'Custom')").bind(id, name).run();
            skill = { id };
          }
        }
        if (!skill) throw new HttpError(422, "Unknown skill");
        if (seen.has(skill.id)) continue;
        seen.add(skill.id);
        statements.push(
          db
            .prepare("INSERT INTO student_skills (id, user_id, skill_id, proficiency, experience_verified, updated_at) VALUES (?, ?, ?, ?, 0, ?)")
            .bind(newId(), user.id, skill.id, proficiency, now),
        );
      }
      await db.prepare("DELETE FROM student_skills WHERE user_id = ?").bind(user.id).run();
      if (statements.length) await db.batch(statements);
      return json(await skillsList(db, user.id));
    }
  }

  if (section === "interests") {
    if (method === "GET") {
      const rows = await db
        .prepare("SELECT i.id AS id, i.name AS name, i.category AS category FROM user_interests ui JOIN interests i ON i.id = ui.interest_id WHERE ui.user_id = ? ORDER BY i.name")
        .bind(user.id)
        .all<{ id: string; name: string; category: string }>();
      const profile = await loadProfile(db, user.id);
      return json({ interests: rows.results, custom_interests: parseJson<string[]>(profile?.custom_interests ?? null, []) });
    }
    if (method === "PUT") {
      const payload = await readBody<{ interest_ids?: string[]; custom_interests?: string[] }>(request);
      const ids = Array.from(new Set(payload.interest_ids ?? []));
      for (const id of ids) {
        const found = await db.prepare("SELECT id FROM interests WHERE id = ?").bind(id).first();
        if (!found) throw new HttpError(422, "Unknown interest id");
      }
      const custom = (payload.custom_interests ?? []).map((n) => String(n).trim()).filter(Boolean).slice(0, 20);
      await db.prepare("DELETE FROM user_interests WHERE user_id = ?").bind(user.id).run();
      const statements = ids.map((id) => db.prepare("INSERT OR IGNORE INTO user_interests (user_id, interest_id) VALUES (?, ?)").bind(user.id, id));
      statements.push(db.prepare("UPDATE user_profiles SET custom_interests = ?, updated_at = ? WHERE user_id = ?").bind(JSON.stringify(custom), nowIso(), user.id));
      await db.batch(statements);
      return json({ interest_ids: ids, custom_interests: custom });
    }
  }

  if (section === "learning-goals") {
    if (method === "GET") {
      const rows = await db
        .prepare("SELECT g.id AS id, g.name AS name FROM student_learning_goals sg JOIN learning_goals g ON g.id = sg.goal_id WHERE sg.user_id = ? ORDER BY g.name")
        .bind(user.id)
        .all<{ id: string; name: string }>();
      return json(rows.results.map((g) => ({ id: g.id, name: g.name, category: null })));
    }
    if (method === "PUT") {
      const payload = await readBody<{ goal_ids?: string[] }>(request);
      const ids = Array.from(new Set(payload.goal_ids ?? []));
      const found = [];
      for (const id of ids) {
        const goal = await db.prepare("SELECT id, name FROM learning_goals WHERE id = ?").bind(id).first<{ id: string; name: string }>();
        if (!goal) throw new HttpError(422, "Unknown goal id");
        found.push(goal);
      }
      await db.prepare("DELETE FROM student_learning_goals WHERE user_id = ?").bind(user.id).run();
      if (ids.length) {
        await db.batch(ids.map((id) => db.prepare("INSERT OR IGNORE INTO student_learning_goals (user_id, goal_id) VALUES (?, ?)").bind(user.id, id)));
      }
      return json(found.map((g) => ({ id: g.id, name: g.name, category: null })));
    }
  }

  if (section === "recommendation-preferences") {
    if (method === "GET") {
      const profile = (await loadProfile(db, user.id)) ?? ((await profileOut(db, user)) && (await loadProfile(db, user.id))!);
      return json(preferencesOut(profile));
    }
    if (method === "PUT") {
      const payload = await readBody<Record<string, unknown>>(request);
      const formats = Array.isArray(payload.preferred_formats) ? payload.preferred_formats.map(String) : FORMAT_OPTIONS;
      if (formats.some((f) => !FORMAT_OPTIONS.includes(f))) throw new HttpError(422, "Unknown event format");
      const levels = Array.isArray(payload.preferred_levels) ? payload.preferred_levels.map(String) : LEVEL_OPTIONS;
      if (levels.some((l) => !LEVEL_OPTIONS.includes(l))) throw new HttpError(422, "Unknown experience level");
      const categories = Array.isArray(payload.preferred_categories) ? payload.preferred_categories.map(String) : [];
      const teamMode = String(payload.preferred_team_mode ?? "any");
      if (!["any", "individual", "team"].includes(teamMode)) throw new HttpError(422, "Invalid team preference");
      const maxDays = optionalNumber(payload.preferred_max_duration_days, 1, 365, "Maximum duration");
      const freeOnly = payload.free_only ? 1 : 0;
      await db.prepare("INSERT OR IGNORE INTO user_profiles (user_id, updated_at) VALUES (?, ?)").bind(user.id, nowIso()).run();
      await db
        .prepare(
          `UPDATE user_profiles SET preferred_formats = ?, preferred_categories = ?, preferred_levels = ?, free_only = ?,
           preferred_team_mode = ?, preferred_max_duration_days = ?, updated_at = ? WHERE user_id = ?`,
        )
        .bind(JSON.stringify(formats), JSON.stringify(categories), JSON.stringify(levels), freeOnly, teamMode, maxDays, nowIso(), user.id)
        .run();
      const profile = (await loadProfile(db, user.id))!;
      return json(preferencesOut(profile));
    }
  }

  if (section === "saved-events") {
    if (method === "GET" && path.length === 2) {
      const rows = await db
        .prepare("SELECT event_id FROM saved_events WHERE user_id = ? ORDER BY saved_at DESC")
        .bind(user.id)
        .all<{ event_id: string }>();
      if (rows.results.length === 0) return json([]);
      const all = await loadEvents(db, { includePast: true });
      const byId = new Map(all.map((e) => [e.row.id, e]));
      const profile = await loadProfile(db, user.id);
      const ctx = await buildStudentContext(db, user, profile);
      const items = [];
      for (const row of rows.results) {
        const event = byId.get(row.event_id);
        if (!event) continue;
        const match = event.row.status === "published" ? scoreEvent(event, ctx) : null;
        items.push(eventToOut(event, { match, isSaved: true, distanceKm: eventDistance(event, profile) }));
      }
      return json(items);
    }
    if (path.length === 3 && (method === "POST" || method === "DELETE")) {
      const eventId = path[2];
      if (method === "POST") {
        const event = await db.prepare("SELECT id FROM events WHERE id = ? AND deleted_at IS NULL").bind(eventId).first();
        if (!event) throw new HttpError(404, "Event not found");
        await db.prepare("INSERT OR IGNORE INTO saved_events (user_id, event_id, saved_at) VALUES (?, ?, ?)").bind(user.id, eventId, nowIso()).run();
        return json({ event_id: eventId, saved: true }, 201);
      }
      await db.prepare("DELETE FROM saved_events WHERE user_id = ? AND event_id = ?").bind(user.id, eventId).run();
      return json({ event_id: eventId, saved: false });
    }
  }
  throw new HttpError(404, "Not found");
}

// ---------------------------------------------------------------------------
// Events + recommendations
// ---------------------------------------------------------------------------

function sortEvents(events: EventRecord[], sort: string): EventRecord[] {
  const time = (value: string | null) => (value ? new Date(value).getTime() : Number.MAX_SAFE_INTEGER);
  const copy = [...events];
  if (sort === "deadline") {
    copy.sort((a, b) => time(a.row.registration_deadline) - time(b.row.registration_deadline) || time(a.row.event_start) - time(b.row.event_start));
  } else if (sort === "newest") {
    copy.sort((a, b) => new Date(b.row.discovered_at).getTime() - new Date(a.row.discovered_at).getTime());
  } else {
    copy.sort((a, b) => time(a.row.event_start) - time(b.row.event_start) || a.row.title.localeCompare(b.row.title));
  }
  return copy;
}

async function handleEvents(request: Request, db: D1Database, method: string, path: string[], url: URL) {
  const user = await getOptionalUser(request, db);
  const sub = path[1];
  const profile = user ? await loadProfile(db, user.id) : null;
  const ctx: StudentContext | null = user ? await buildStudentContext(db, user, profile) : null;
  const score = (record: EventRecord) => (ctx ? scoreEvent(record, ctx) : null);

  if (method === "GET" && sub === "recommended") {
    if (!user || !ctx) throw new HttpError(401, "Not authenticated");
    await maybeRefresh(db).catch(() => null);
    const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") ?? 12)));
    const recType = url.searchParams.get("recommendation_type");
    const all = await loadEvents(db, { includePast: false });
    const fbRows = await db
      .prepare("SELECT event_id, feedback_type FROM recommendation_feedback WHERE user_id = ? ORDER BY created_at ASC")
      .bind(user.id)
      .all<{ event_id: string; feedback_type: string }>();
    const adjustments = feedbackAdjustments(all, fbRows.results);
    const saved = await savedEventIds(db, user.id, all.map((e) => e.row.id));
    const ranked: Array<{ score: number; event: EventRecord; match: ReturnType<typeof scoreEvent> }> = [];
    for (const event of all) {
      if (adjustments.excluded.has(event.row.id)) continue;
      const result = scoreEvent(event, ctx);
      if (result.eligibility === "not_eligible") continue;
      if (recType && result.recommendation_type !== recType) continue;
      const delta = adjustments.deltas[event.row.id] ?? 0;
      result.score = Math.round(Math.max(0, Math.min(100, result.score + delta)) * 10) / 10;
      ranked.push({ score: result.score, event, match: result });
    }
    ranked.sort((a, b) => b.score - a.score);
    const items = ranked.slice(0, limit).map(({ event, match }) =>
      eventToOut(event, { match, isSaved: saved.has(event.row.id), distanceKm: eventDistance(event, profile) }),
    );
    return json({ items, generated_at: nowIso() });
  }

  if (method === "GET" && sub === "upcoming") {
    await maybeRefresh(db).catch(() => null);
    const pageSize = Math.min(50, Math.max(1, Number(url.searchParams.get("page_size") ?? 12)));
    const all = await loadEvents(db, { includePast: false });
    const events = all
      .filter((e) => e.row.event_start)
      .sort((a, b) => new Date(a.row.event_start!).getTime() - new Date(b.row.event_start!).getTime())
      .slice(0, pageSize);
    const saved = await savedEventIds(db, user?.id ?? null, events.map((e) => e.row.id));
    return json(events.map((e) => eventToOut(e, { match: score(e), isSaved: saved.has(e.row.id), distanceKm: eventDistance(e, profile) })));
  }

  if (method === "GET" && sub === "deadlines") {
    await maybeRefresh(db).catch(() => null);
    const now = new Date();
    const all = await loadEvents(db, { includePast: false });
    const saved = await savedEventIds(db, user?.id ?? null, all.map((e) => e.row.id));
    const buckets: Record<string, unknown[]> = {
      closing_today: [], closing_tomorrow: [], closing_in_three_days: [], closing_this_week: [], opening_soon: [], starting_soon: [],
    };
    const sorted = [...all].sort((a, b) => (parseDate(a.row.registration_deadline)?.getTime() ?? 9e15) - (parseDate(b.row.registration_deadline)?.getTime() ?? 9e15));
    for (const event of sorted) {
      const out = eventToOut(event, { match: score(event), isSaved: saved.has(event.row.id), distanceKm: eventDistance(event, profile) });
      const deadline = parseDate(event.row.registration_deadline);
      const statusOk = !["closed", "completed", "cancelled"].includes(event.row.registration_status);
      if (deadline && statusOk) {
        const delta = deadline.getTime() - now.getTime();
        if (delta >= 0 && delta <= 24 * 3600000) buckets.closing_today.push(out);
        else if (delta > 24 * 3600000 && delta <= 48 * 3600000) buckets.closing_tomorrow.push(out);
        else if (delta > 48 * 3600000 && delta <= 72 * 3600000) buckets.closing_in_three_days.push(out);
        else if (delta > 72 * 3600000 && delta <= 7 * 86400000) buckets.closing_this_week.push(out);
      }
      const start = parseDate(event.row.registration_start);
      if (start && start.getTime() >= now.getTime() && start.getTime() <= now.getTime() + 14 * 86400000) buckets.opening_soon.push(out);
      const eventStart = parseDate(event.row.event_start);
      if (eventStart && eventStart.getTime() >= now.getTime() && eventStart.getTime() <= now.getTime() + 7 * 86400000) buckets.starting_soon.push(out);
    }
    for (const key of Object.keys(buckets)) buckets[key] = buckets[key].slice(0, 20);
    return json(buckets);
  }

  if (method === "GET" && sub === "categories") {
    await maybeRefresh(db).catch(() => null);
    const all = await loadEvents(db, { includePast: false });
    const counts = new Map<string, { slug: string; name: string; event_count: number }>();
    for (const event of all) {
      for (const category of event.categories) {
        const current = counts.get(category.slug) ?? { slug: category.slug, name: category.name, event_count: 0 };
        current.event_count += 1;
        counts.set(category.slug, current);
      }
    }
    return json([...counts.values()].sort((a, b) => a.name.localeCompare(b.name)));
  }

  if (method === "GET" && sub === "nearby") {
    let lat = url.searchParams.get("lat") !== null ? Number(url.searchParams.get("lat")) : null;
    let lng = url.searchParams.get("lng") !== null ? Number(url.searchParams.get("lng")) : null;
    if (lat === null && profile?.latitude != null) lat = profile.latitude;
    if (lng === null && profile?.longitude != null) lng = profile.longitude;
    if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      throw new HttpError(400, "Provide lat and lng, or save your location in your profile");
    }
    const radius = Number(url.searchParams.get("radius_km") ?? profile?.preferred_radius_km ?? 50) || 50;
    const pageSize = Math.min(50, Math.max(1, Number(url.searchParams.get("page_size") ?? 24)));
    await maybeRefresh(db).catch(() => null);
    const all = await loadEvents(db, { includePast: false });
    const scored: Array<{ distance: number; event: EventRecord }> = [];
    for (const event of all) {
      if (!["offline", "hybrid"].includes(event.row.format)) continue;
      if (event.row.latitude === null || event.row.longitude === null) continue;
      const distance = haversineKm(lat, lng, event.row.latitude, event.row.longitude);
      if (distance <= radius) scored.push({ distance, event });
    }
    scored.sort((a, b) => a.distance - b.distance);
    const top = scored.slice(0, pageSize);
    const saved = await savedEventIds(db, user?.id ?? null, top.map((t) => t.event.row.id));
    return json(top.map(({ event, distance }) => eventToOut(event, { match: score(event), isSaved: saved.has(event.row.id), distanceKm: distance })));
  }

  if (method === "GET" && (sub === undefined || path.length === 1)) {
    await maybeRefresh(db).catch(() => null);
    const params = url.searchParams;
    const includePast = params.get("include_past") === "true";
    const q = (params.get("q") ?? "").trim().toLowerCase();
    const eventType = params.get("event_type") ?? "";
    const format = params.get("format") ?? "";
    const category = params.get("category") ?? "";
    const city = (params.get("city") ?? "").trim().toLowerCase();
    const state = (params.get("state") ?? "").trim().toLowerCase();
    const country = (params.get("country") ?? "").trim().toLowerCase();
    const free = params.get("free");
    const level = params.get("level") ?? "";
    const sort = params.get("sort") ?? "upcoming";
    const page = Math.max(1, Number(params.get("page") ?? 1) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(params.get("page_size") ?? 12) || 12));
    let events = await loadEvents(db, { includePast });
    events = events.filter((event) => {
      const row = event.row;
      if (q) {
        const haystack = [row.title, row.organizer_name, row.description, row.city, row.state].join(" ").toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      if (eventType && row.event_type !== eventType) return false;
      if (format && row.format !== format) return false;
      if (city && (row.city ?? "").toLowerCase() !== city) return false;
      if (state && (row.state ?? "").toLowerCase() !== state) return false;
      if (country && (row.country ?? "").toLowerCase() !== country) return false;
      if (free === "true" && Number(row.registration_fee || 0) !== 0) return false;
      if (free === "false" && Number(row.registration_fee || 0) <= 0) return false;
      if (level && row.experience_level !== level) return false;
      if (category && !event.categories.some((c) => c.slug === category)) return false;
      return true;
    });
    const total = events.length;
    events = sortEvents(events, sort);
    const pageItems = events.slice((page - 1) * pageSize, page * pageSize);
    const saved = await savedEventIds(db, user?.id ?? null, pageItems.map((e) => e.row.id));
    const items = pageItems.map((e) => eventToOut(e, { match: score(e), isSaved: saved.has(e.row.id), distanceKm: eventDistance(e, profile) }));
    return json({ items, total, page, page_size: pageSize });
  }

  // /events/{id} and sub-resources
  if (method === "GET" && path.length === 2) {
    await maybeRefresh(db).catch(() => null);
    const event = await getEventOr404(db, sub);
    const saved = await savedEventIds(db, user?.id ?? null, [event.row.id]);
    return json(
      eventToOut(event, { match: score(event), isSaved: saved.has(event.row.id), distanceKm: eventDistance(event, profile), includeSources: true }),
    );
  }

  if (path.length === 3) {
    const [, ref, action] = path;
    const event = await getEventOr404(db, ref);
    if (method === "GET" && action === "match") {
      if (!user || !ctx) throw new HttpError(401, "Not authenticated");
      const result = scoreEvent(event, ctx);
      return json({ ...result, weights: WEIGHTS });
    }
    if (method === "GET" && action === "eligibility") {
      if (!user || !ctx) throw new HttpError(401, "Not authenticated");
      const [eligibility, reasons] = evaluateEligibility(event, ctx);
      return json({ eligibility, reasons });
    }
    if (method === "GET" && action === "history") {
      const rows = await db
        .prepare("SELECT id, changed_field, old_value, new_value, changed_at FROM event_change_logs WHERE event_id = ? ORDER BY changed_at DESC LIMIT 50")
        .bind(event.row.id)
        .all();
      return json(rows.results);
    }
    if (method === "POST" && action === "report") {
      if (!user) throw new HttpError(401, "Not authenticated");
      const payload = await readBody<{ reason?: string }>(request);
      const reason = String(payload.reason ?? "").trim();
      if (!reason) throw new HttpError(422, "Reason is required");
      const id = newId();
      await db
        .prepare("INSERT INTO moderation_reports (id, reporter_id, event_id, reason, created_at) VALUES (?, ?, ?, ?, ?)")
        .bind(id, user.id, event.row.id, reason.slice(0, 2000), nowIso())
        .run();
      return json({ detail: "Report submitted for review", report_id: id }, 201);
    }
  }
  throw new HttpError(404, "Not found");
}

// ---------------------------------------------------------------------------
// Recommendations, registrations, notifications
// ---------------------------------------------------------------------------

async function handleRecommendations(request: Request, db: D1Database, method: string, path: string[]) {
  if (method === "POST" && path[1] === "feedback") {
    const user = await requireUser(request, db);
    const payload = await readBody<{ event_id?: string; feedback_type?: string }>(request);
    const event = payload.event_id ? await db.prepare("SELECT id FROM events WHERE id = ? AND deleted_at IS NULL").bind(payload.event_id).first() : null;
    if (!event) throw new HttpError(404, "Event not found");
    const type = String(payload.feedback_type ?? "");
    if (!FEEDBACK_TYPES.includes(type)) throw new HttpError(422, "Invalid feedback type");
    await db
      .prepare("INSERT INTO recommendation_feedback (id, user_id, event_id, feedback_type, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(newId(), user.id, payload.event_id, type, nowIso())
      .run();
    return json({ detail: "Feedback recorded", feedback_type: type }, 201);
  }
  throw new HttpError(404, "Not found");
}

const KNOWN_PLATFORMS: Record<string, string> = {
  "devfolio.co": "Devfolio", "unstop.com": "Unstop", "hackerearth.com": "HackerEarth", "devpost.com": "Devpost",
  "mlh.io": "Major League Hacking", "codeforces.com": "Codeforces", "hackerrank.com": "HackerRank", "meetup.com": "Meetup",
  "lu.ma": "Luma", "docs.google.com": "Google Forms", "forms.gle": "Google Forms",
};
const APPROVABLE_FIELDS = ["full_name", "email", "phone", "college_name", "degree", "graduation_year", "skills", "portfolio_url", "github_url"];

function platformFor(host: string | null): string | null {
  if (!host) return null;
  const clean = host.toLowerCase().replace(/^www\./, "");
  for (const [domain, name] of Object.entries(KNOWN_PLATFORMS)) {
    if (clean === domain || clean.endsWith(`.${domain}`)) return name;
  }
  return null;
}

async function handleRegistrations(request: Request, db: D1Database, method: string, path: string[]) {
  const user = await requireUser(request, db);
  const sub = path[1];

  if (sub === "profile") {
    let row = await db.prepare("SELECT * FROM registration_profiles WHERE user_id = ?").bind(user.id).first<{ approved_profile_fields: string; consent_updated_at: string | null }>();
    if (!row) {
      await db.prepare("INSERT INTO registration_profiles (id, user_id, approved_profile_fields) VALUES (?, ?, '{}')").bind(newId(), user.id).run();
      row = { approved_profile_fields: "{}", consent_updated_at: null };
    }
    const data = parseJson<Record<string, unknown>>(row.approved_profile_fields, {});
    return json({
      full_name: data.full_name ?? null,
      email: data.email ?? null,
      phone: data.phone ?? null,
      college_name: data.college_name ?? null,
      degree: data.degree ?? null,
      graduation_year: data.graduation_year ?? null,
      skills: data.skills ?? [],
      portfolio_url: data.portfolio_url ?? null,
      github_url: data.github_url ?? null,
      approved_fields: APPROVABLE_FIELDS.filter((f) => f in data),
      consent_updated_at: row.consent_updated_at,
    });
  }

  if (path.length === 3 && path[2] === "capabilities") {
    const event = await getEventOr404(db, sub);
    const hasUrl = Boolean(event.row.registration_url);
    return json({
      event_id: event.row.id,
      registration_level: hasUrl ? 1 : 0,
      direct_link_supported: hasUrl,
      autofill_supported: false,
      organizer_integration_supported: false,
      registration_status: event.row.registration_status,
      note: hasUrl
        ? "Direct official registration link. Autofill and organizer integrations are not enabled for this event."
        : "No official registration link is available for this event.",
    });
  }

  if (path.length === 3 && path[2] === "click" && method === "POST") {
    const event = await getEventOr404(db, sub);
    const registrationUrl = event.row.registration_url;
    if (!registrationUrl) throw new HttpError(400, "This event has no official registration URL yet");
    let parsed: URL;
    try {
      parsed = new URL(registrationUrl);
    } catch {
      throw new HttpError(400, "Registration URL is not valid");
    }
    if (!["http:", "https:"].includes(parsed.protocol)) throw new HttpError(400, "Registration URL is not valid");
    const host = parsed.hostname.toLowerCase() || null;
    await db
      .prepare("INSERT INTO registration_clicks (id, user_id, event_id, destination_domain, clicked_at) VALUES (?, ?, ?, ?, ?)")
      .bind(newId(), user.id, event.row.id, host, nowIso())
      .run();
    return json({
      event_id: event.row.id,
      registration_url: registrationUrl,
      destination_domain: host,
      platform: platformFor(host),
      tracked: true,
      note: "You will be sent to the official registration page. A click does not confirm your registration - finish the steps on the official page.",
    });
  }
  throw new HttpError(404, "Not found");
}

async function handleNotifications(request: Request, db: D1Database, method: string, path: string[]) {
  const user = await requireUser(request, db);
  const sub = path[1];

  if (sub === "reminders") {
    if (path.length === 2 && method === "GET") {
      await deliverDueReminders(db, user.id);
      const rows = await db.prepare("SELECT * FROM event_reminders WHERE user_id = ? ORDER BY remind_at ASC").bind(user.id).all<ReminderRow>();
      return json(rows.results.map(serializeReminder));
    }
    if (path.length === 3) {
      const eventId = path[2];
      if (method === "POST") {
        const event = await db.prepare("SELECT * FROM events WHERE id = ? AND status = 'published' AND deleted_at IS NULL").bind(eventId).first<EventRow>();
        if (!event) throw new HttpError(404, "Event not found");
        const existing = await db.prepare("SELECT * FROM event_reminders WHERE user_id = ? AND event_id = ?").bind(user.id, event.id).first<ReminderRow>();
        if (existing) return json(serializeReminder(existing), 201);
        const now = new Date();
        const deadline = parseDate(event.registration_deadline);
        const start = parseDate(event.event_start);
        let remindAt: Date;
        let reason: string;
        if (deadline && deadline.getTime() > now.getTime()) {
          remindAt = new Date(Math.max(now.getTime(), deadline.getTime() - 24 * 3600000));
          reason = "Registration closes soon";
        } else if (start && start.getTime() > now.getTime()) {
          remindAt = new Date(Math.max(now.getTime(), start.getTime() - 24 * 3600000));
          reason = "Event starts soon";
        } else {
          throw new HttpError(400, "This event has no upcoming deadline or start time to remind you about");
        }
        const row: ReminderRow = { id: newId(), user_id: user.id, event_id: event.id, remind_at: remindAt.toISOString(), sent_at: null, created_at: nowIso() };
        await db
          .prepare("INSERT INTO event_reminders (id, user_id, event_id, remind_at, sent_at, created_at) VALUES (?, ?, ?, ?, NULL, ?)")
          .bind(row.id, row.user_id, row.event_id, row.remind_at, row.created_at)
          .run();
        return json({ ...serializeReminder(row), reason }, 201);
      }
      if (method === "DELETE") {
        await db.prepare("DELETE FROM event_reminders WHERE user_id = ? AND event_id = ?").bind(user.id, eventId).run();
        return json({ event_id: eventId, reminding: false });
      }
    }
    throw new HttpError(404, "Not found");
  }

  if (path.length === 3 && path[2] === "read" && method === "PATCH") {
    const row = await db.prepare("SELECT * FROM notifications WHERE id = ? AND user_id = ?").bind(sub, user.id).first<NotificationRow>();
    if (!row) throw new HttpError(404, "Notification not found");
    await db.prepare("UPDATE notifications SET is_read = 1 WHERE id = ?").bind(row.id).run();
    return json(serializeNotification({ ...row, is_read: 1 }));
  }

  if (path.length === 1 && method === "GET") {
    await deliverDueReminders(db, user.id);
    const unreadOnly = new URL(request.url).searchParams.get("unread_only") === "true";
    const rows = await db
      .prepare(`SELECT * FROM notifications WHERE user_id = ?${unreadOnly ? " AND is_read = 0" : ""} ORDER BY created_at DESC LIMIT 100`)
      .bind(user.id)
      .all<NotificationRow>();
    return json(rows.results.map(serializeNotification));
  }
  throw new HttpError(404, "Not found");
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export async function handleApi(request: Request, path: string[]): Promise<Response> {
  try {
    const db = getDb();
    await ensureDatabase();
    const method = request.method.toUpperCase();
    const url = new URL(request.url);
    const [root, ...rest] = path;

    if (root === "auth") return await handleAuth(request, db, method, path);
    if (root === "meta") return await handleMeta(request, db, method, path);
    if (root === "users") return await handleUsers(request, db, method, path);
    if (root === "events") return await handleEvents(request, db, method, path, url);
    if (root === "recommendations") return await handleRecommendations(request, db, method, path);
    if (root === "registrations") return await handleRegistrations(request, db, method, path);
    if (root === "notifications") return await handleNotifications(request, db, method, path);
    if (root === "discovery" && rest[0] === "refresh" && method === "POST") {
      const { runDiscovery } = await import("./discovery");
      const stats = await runDiscovery(db);
      return json(stats);
    }
    throw new HttpError(404, "Not found");
  } catch (error) {
    return errorResponse(error);
  }
}

export { isUpcoming };
