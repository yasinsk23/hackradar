// Event loading and JSON serialization for API responses.

import type { D1Database } from "./d1";
import { PROFICIENCY_LABELS, type MatchResult } from "./engine";
import { newId, nowIso, parseDate, parseJson, type EventCategory, type EventRecord, type EventRow, type EventSourceRow } from "./models";

export function isUpcoming(row: EventRow, now: Date = new Date()): boolean {
  const start = parseDate(row.event_start);
  if (start) return start.getTime() >= now.getTime();
  const end = parseDate(row.event_end);
  return !end || end.getTime() >= now.getTime();
}

/** Load events (published, not deleted) with their categories. Optionally include past events. */
export async function loadEvents(db: D1Database, opts: { includePast?: boolean } = {}): Promise<EventRecord[]> {
  const rows = await db
    .prepare("SELECT * FROM events WHERE status = 'published' AND deleted_at IS NULL ORDER BY event_start ASC")
    .all<EventRow>();
  const links = await db
    .prepare(
      "SELECT ec.event_id AS event_id, c.slug AS slug, c.name AS name FROM event_categories ec JOIN event_category_defs c ON c.id = ec.category_id",
    )
    .all<{ event_id: string; slug: string; name: string }>();
  const byEvent = new Map<string, EventCategory[]>();
  for (const link of links.results) {
    const list = byEvent.get(link.event_id) ?? [];
    list.push({ slug: link.slug, name: link.name });
    byEvent.set(link.event_id, list);
  }
  const now = new Date();
  return rows.results
    .filter((row) => opts.includePast || isUpcoming(row, now))
    .map((row) => ({
      row,
      categories: (byEvent.get(row.id) ?? []).sort((a, b) => a.name.localeCompare(b.name)),
    }));
}

export async function loadEventByIdOrSlug(db: D1Database, ref: string): Promise<EventRecord | null> {
  const row =
    (await db.prepare("SELECT * FROM events WHERE id = ? AND status = 'published' AND deleted_at IS NULL").bind(ref).first<EventRow>()) ??
    (await db.prepare("SELECT * FROM events WHERE slug = ? AND status = 'published' AND deleted_at IS NULL").bind(ref).first<EventRow>());
  if (!row) return null;
  const links = await db
    .prepare(
      "SELECT c.slug AS slug, c.name AS name FROM event_categories ec JOIN event_category_defs c ON c.id = ec.category_id WHERE ec.event_id = ?",
    )
    .bind(row.id)
    .all<EventCategory>();
  const sources = await db
    .prepare("SELECT id, event_id, source_name, source_type, source_url, first_seen_at, last_seen_at FROM event_sources WHERE event_id = ?")
    .bind(row.id)
    .all<EventSourceRow>();
  return {
    row,
    categories: links.results.sort((a, b) => a.name.localeCompare(b.name)),
    sources: sources.results,
  };
}

export async function savedEventIds(db: D1Database, userId: string | null, eventIds: string[]): Promise<Set<string>> {
  if (!userId || eventIds.length === 0) return new Set();
  const placeholders = eventIds.map(() => "?").join(",");
  const rows = await db
    .prepare(`SELECT event_id FROM saved_events WHERE user_id = ? AND event_id IN (${placeholders})`)
    .bind(userId, ...eventIds)
    .all<{ event_id: string }>();
  return new Set(rows.results.map((r) => r.event_id));
}

export function eventToOut(
  event: EventRecord,
  opts: { match?: MatchResult | null; isSaved?: boolean; distanceKm?: number | null; includeSources?: boolean } = {},
) {
  const row = event.row;
  const data: Record<string, unknown> = {
    id: row.id,
    title: row.title,
    slug: row.slug,
    description: row.description,
    organizer_name: row.organizer_name,
    organizer_website: row.organizer_website,
    event_type: row.event_type,
    format: row.format,
    status: row.status,
    verification_status: row.verification_status,
    registration_status: row.registration_status,
    registration_url: row.registration_url,
    official_website: row.official_website,
    registration_start: row.registration_start,
    registration_deadline: row.registration_deadline,
    event_start: row.event_start,
    event_end: row.event_end,
    timezone: row.timezone,
    venue_name: row.venue_name,
    city: row.city,
    state: row.state,
    country: row.country,
    latitude: row.latitude,
    longitude: row.longitude,
    distance_km: opts.distanceKm !== undefined && opts.distanceKm !== null ? Math.round(opts.distanceKm * 10) / 10 : null,
    registration_fee: Number(row.registration_fee || 0),
    currency: row.currency,
    prize_pool: row.prize_pool !== null && row.prize_pool !== undefined ? Number(row.prize_pool) : null,
    prize_currency: row.prize_currency,
    min_team_size: row.min_team_size,
    max_team_size: row.max_team_size,
    eligibility: row.eligibility,
    required_skills: parseJson<string[]>(row.required_skills, []),
    preferred_skills: parseJson<string[]>(row.preferred_skills, []),
    experience_level: row.experience_level,
    learning_outcomes: parseJson<string[]>(row.learning_outcomes, []),
    banner_url: row.banner_url,
    categories: event.categories.map((c) => c.slug),
    category_names: event.categories.map((c) => c.name),
    discovered_at: row.discovered_at,
    last_verified_at: row.last_verified_at,
    last_updated_at: row.last_updated_at,
    is_saved: Boolean(opts.isSaved),
    match: opts.match ? { ...opts.match, weights: undefined } : null,
  };
  if (opts.match) {
    const { score, breakdown, recommendation_type, explanations, eligibility, eligibility_reasons } = opts.match;
    data.match = { score, breakdown, weights: MATCH_WEIGHTS, recommendation_type, explanations, eligibility, eligibility_reasons };
  }
  if (opts.includeSources) {
    data.sources = (event.sources ?? []).map((s) => ({
      id: s.id,
      source_name: s.source_name,
      source_type: s.source_type,
      source_url: s.source_url,
      first_seen_at: s.first_seen_at,
      last_seen_at: s.last_seen_at,
    }));
  }
  return data;
}

import { WEIGHTS as MATCH_WEIGHTS } from "./engine";

export function studentSkillOut(row: {
  id: string;
  skill_id: string;
  skill_name: string;
  category: string;
  proficiency: number;
  years_experience: number | null;
  projects: string | null;
  experience_verified: number;
  updated_at: string;
}) {
  return {
    id: row.id,
    skill_id: row.skill_id,
    skill_name: row.skill_name,
    category: row.category,
    proficiency: row.proficiency,
    proficiency_label: PROFICIENCY_LABELS[row.proficiency] ?? "Beginner",
    years_experience: row.years_experience,
    projects: parseJson<string[]>(row.projects, []),
    experience_verified: Boolean(row.experience_verified),
    updated_at: row.updated_at,
  };
}

export function newRowId(): string {
  return newId();
}

export function timestamp(): string {
  return nowIso();
}
