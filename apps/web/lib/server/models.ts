// Row types and small helpers for the Cloudflare D1 database.

export type Json = Record<string, unknown> | unknown[] | string | number | boolean | null;

export interface UserRow {
  id: string;
  email: string;
  full_name: string;
  password_hash: string | null;
  avatar_url: string | null;
  role: string;
  email_verified: number;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface ProfileRow {
  user_id: string;
  college_name: string | null;
  degree: string | null;
  department: string | null;
  academic_year: number | null;
  graduation_year: number | null;
  city: string | null;
  state: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  preferred_radius_km: number;
  profile_visibility: string;
  github_url: string | null;
  portfolio_url: string | null;
  previous_hackathons: number;
  completed_projects: number;
  custom_interests: string | null;
  preferred_formats: string | null;
  preferred_categories: string | null;
  preferred_levels: string | null;
  free_only: number;
  preferred_team_mode: string;
  preferred_max_duration_days: number | null;
  updated_at: string;
}

export interface EventRow {
  id: string;
  title: string;
  slug: string;
  description: string;
  organizer_name: string;
  organizer_website: string | null;
  event_type: string;
  format: string;
  status: string;
  verification_status: string;
  registration_status: string;
  registration_url: string | null;
  official_website: string | null;
  registration_start: string | null;
  registration_deadline: string | null;
  event_start: string | null;
  event_end: string | null;
  timezone: string;
  venue_name: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  registration_fee: number;
  currency: string;
  prize_pool: number | null;
  prize_currency: string;
  min_team_size: number | null;
  max_team_size: number | null;
  eligibility: string | null;
  eligibility_rules: string | null;
  required_skills: string | null;
  preferred_skills: string | null;
  experience_level: string;
  learning_outcomes: string | null;
  banner_url: string | null;
  discovered_at: string;
  last_verified_at: string | null;
  last_updated_at: string;
  deleted_at: string | null;
}

export interface EventSourceRow {
  id: string;
  event_id: string;
  source_name: string;
  source_type: string;
  source_url: string;
  first_seen_at: string;
  last_seen_at: string;
}

export interface EventCategory {
  slug: string;
  name: string;
}

export interface EventRecord {
  row: EventRow;
  categories: EventCategory[];
  sources?: EventSourceRow[];
}

export interface NotificationRow {
  id: string;
  user_id: string;
  event_id: string | null;
  notification_type: string;
  title: string;
  body: string;
  is_read: number;
  scheduled_at: string | null;
  sent_at: string | null;
  created_at: string;
}

export interface ReminderRow {
  id: string;
  user_id: string;
  event_id: string;
  remind_at: string;
  sent_at: string | null;
  created_at: string;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function newId(): string {
  return crypto.randomUUID();
}

export function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (value === null || value === undefined || value === "") return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function toBool(value: unknown): boolean {
  return value === 1 || value === true || value === "1" || value === "true";
}

export function numOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
