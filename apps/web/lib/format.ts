import type { EventItem } from "./types";

/** Parse an ISO timestamp. Naive timestamps from the API are UTC. */
export function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const hasZone = /[zZ]$|[+-]\d{2}:?\d{2}$/.test(value);
  const date = new Date(hasZone ? value : `${value}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(value: string | null | undefined): string {
  const date = parseDate(value);
  if (!date) return "Date not announced";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

export function formatDateTime(value: string | null | undefined): string {
  const date = parseDate(value);
  if (!date) return "Not announced";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function formatEventDates(event: Pick<EventItem, "event_start" | "event_end">): string {
  const start = parseDate(event.event_start);
  const end = parseDate(event.event_end);
  if (!start) return "Dates not announced";
  const startText = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(start);
  if (!end) return startText;
  const sameDay = start.toDateString() === end.toDateString();
  const endText = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(end);
  return sameDay ? `${startText} – ${endText}` : `${startText} – ${endText}`;
}

export interface DeadlineInfo {
  text: string;
  tone: "danger" | "warning" | "muted" | "success";
}

export function deadlineInfo(value: string | null | undefined, registrationStatus?: string): DeadlineInfo {
  if (registrationStatus === "cancelled") return { text: "Cancelled", tone: "danger" };
  if (registrationStatus === "closed" || registrationStatus === "completed") return { text: "Registration closed", tone: "muted" };
  const date = parseDate(value);
  if (!date) return { text: "Deadline not announced", tone: "muted" };
  const diffMs = date.getTime() - Date.now();
  if (diffMs <= 0) return { text: "Registration closed", tone: "muted" };
  const hours = diffMs / 3_600_000;
  if (hours <= 24) return { text: `Closes in ${Math.max(1, Math.round(hours))}h`, tone: "danger" };
  const days = Math.ceil(hours / 24);
  if (days <= 3) return { text: `Closes in ${days} day${days > 1 ? "s" : ""}`, tone: "warning" };
  if (days <= 7) return { text: `Closes in ${days} days`, tone: "warning" };
  return { text: `Closes ${formatDate(value)}`, tone: "muted" };
}

export function formatMoney(value: number | null | undefined, currency = "INR"): string {
  if (value === null || value === undefined) return "—";
  const formatted = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
    notation: value >= 100000 ? "compact" : "standard",
  }).format(value);
  return formatted;
}

export const EVENT_TYPE_LABELS: Record<string, string> = {
  hackathon: "Hackathon",
  tech_fest: "Tech Fest",
  coding_competition: "Coding Competition",
  workshop: "Workshop",
  bootcamp: "Bootcamp",
  innovation_challenge: "Innovation Challenge",
  conference: "Conference",
  other: "Other",
};

export const FORMAT_LABELS: Record<string, string> = {
  online: "Online",
  offline: "Offline",
  hybrid: "Hybrid",
};

export const LEVEL_LABELS: Record<string, string> = {
  beginner: "Beginner friendly",
  intermediate: "Intermediate",
  advanced: "Advanced",
  any: "All levels",
};

export const REGISTRATION_STATUS_LABELS: Record<string, string> = {
  not_open: "Not yet open",
  open: "Open",
  closing_soon: "Closing soon",
  closed: "Closed",
  completed: "Completed",
  postponed: "Postponed",
  cancelled: "Cancelled",
  needs_revalidation: "Needs revalidation",
};

export const VERIFICATION_INFO: Record<string, { label: string; tone: string }> = {
  verified_source: { label: "Verified source", tone: "text-success" },
  official_link_checked: { label: "Official link checked", tone: "text-success" },
  recently_revalidated: { label: "Recently revalidated", tone: "text-success" },
  needs_review: { label: "Needs review", tone: "text-warning" },
  unverified: { label: "Unverified", tone: "text-muted" },
  suspended: { label: "Suspended", tone: "text-danger" },
};

export const RECOMMENDATION_LABELS: Record<string, string> = {
  best_skill_match: "Best skill match",
  skill_growth: "Skill growth opportunity",
  stretch: "Stretch opportunity",
  nearby: "Nearby opportunity",
  high_priority: "High priority",
  general: "Suggested for you",
};

export const FEEDBACK_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "interested", label: "Interested" },
  { value: "not_interested", label: "Not interested" },
  { value: "too_difficult", label: "Too difficult" },
  { value: "too_easy", label: "Too easy" },
  { value: "not_relevant", label: "Not relevant to my skills" },
  { value: "not_eligible", label: "Not eligible" },
  { value: "already_registered", label: "Already registered" },
  { value: "incorrect_info", label: "Incorrect event information" },
];

export function eventLocation(event: Pick<EventItem, "format" | "city" | "state" | "venue_name">): string {
  if (event.format === "online") return "Online";
  const place = [event.city, event.state].filter(Boolean).join(", ");
  return place || event.venue_name || "Location not announced";
}

export function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}
