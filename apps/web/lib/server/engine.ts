// Explainable rule-based recommendation engine (ported from the Python backend).
// M = 0.25*I + 0.25*S + 0.15*L + 0.10*X + 0.10*E + 0.10*G + 0.05*P

import type { D1Database } from "./d1";
import { parseDate, parseJson, type EventRecord, type EventRow, type ProfileRow, type UserRow } from "./models";

export const WEIGHTS: Record<string, number> = {
  interest_alignment: 0.25,
  skill_compatibility: 0.25,
  learning_potential: 0.15,
  experience_suitability: 0.1,
  eligibility_match: 0.1,
  location_availability: 0.1,
  preferences: 0.05,
};

export const PROFICIENCY_LABELS: Record<number, string> = {
  1: "Exploring",
  2: "Beginner",
  3: "Intermediate",
  4: "Advanced",
  5: "Expert",
};

const EXCLUDING_FEEDBACK = new Set(["not_interested", "not_eligible", "already_registered"]);
const PENALTIES: Record<string, number> = {
  too_difficult: 15,
  too_easy: 15,
  not_relevant: 20,
  incorrect_info: 25,
};
const CATEGORY_FEEDBACK_DELTA: Record<string, number> = {
  interested: 6,
  not_interested: -8,
  too_difficult: -5,
  too_easy: -5,
  not_relevant: -8,
};

export interface StudentContext {
  userId: string;
  skillProficiencies: Record<string, number>;
  interests: string[];
  goalNames: string[];
  profile: ProfileRow | null;
  studentLevel: string | null;
}

export interface MatchResult {
  score: number;
  breakdown: Record<string, number>;
  recommendation_type: string;
  explanations: string[];
  eligibility: "eligible" | "not_eligible" | "unknown";
  eligibility_reasons: string[];
}

export interface FeedbackRow {
  event_id: string;
  feedback_type: string;
}

function norm(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

function containsAny(text: string, terms: string[]): boolean {
  const lowered = text.toLowerCase();
  return terms.some((term) => term && lowered.includes(norm(term)));
}

function eventCategorySlugs(event: EventRecord): string[] {
  return event.categories.map((c) => c.slug);
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const radius = 6371;
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const p1 = rad(lat1);
  const p2 = rad(lat2);
  const dPhi = rad(lat2 - lat1);
  const dLambda = rad(lng2 - lng1);
  const a = Math.sin(dPhi / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dLambda / 2) ** 2;
  return 2 * radius * Math.asin(Math.sqrt(Math.min(1, a)));
}

export async function buildStudentContext(db: D1Database, user: UserRow, profile: ProfileRow | null): Promise<StudentContext> {
  const skills = await db
    .prepare(
      "SELECT s.name AS name, ss.proficiency AS proficiency FROM student_skills ss JOIN skills s ON s.id = ss.skill_id WHERE ss.user_id = ?",
    )
    .bind(user.id)
    .all<{ name: string; proficiency: number }>();
  const interests = await db
    .prepare(
      "SELECT i.name AS name FROM user_interests ui JOIN interests i ON i.id = ui.interest_id WHERE ui.user_id = ?",
    )
    .bind(user.id)
    .all<{ name: string }>();
  const goals = await db
    .prepare(
      "SELECT g.name AS name FROM student_learning_goals sg JOIN learning_goals g ON g.id = sg.goal_id WHERE sg.user_id = ?",
    )
    .bind(user.id)
    .all<{ name: string }>();

  const skillProficiencies: Record<string, number> = {};
  for (const row of skills.results) skillProficiencies[norm(row.name)] = row.proficiency;

  const seen = new Set<string>();
  const uniqueInterests: string[] = [];
  const names = [...interests.results.map((r) => r.name), ...parseJson<string[]>(profile?.custom_interests ?? null, [])];
  for (const name of names) {
    const key = norm(name);
    if (key && !seen.has(key)) {
      seen.add(key);
      uniqueInterests.push(name);
    }
  }

  const levels = Object.values(skillProficiencies);
  let studentLevel: string | null = null;
  if (levels.length > 0) {
    const avg = levels.reduce((a, b) => a + b, 0) / levels.length;
    studentLevel = avg <= 2 ? "beginner" : avg <= 3.5 ? "intermediate" : "advanced";
  }

  return {
    userId: user.id,
    skillProficiencies,
    interests: uniqueInterests,
    goalNames: goals.results.map((g) => g.name),
    profile,
    studentLevel,
  };
}

export function evaluateEligibility(event: EventRecord, ctx: StudentContext): ["eligible" | "not_eligible" | "unknown", string[]] {
  const rules = parseJson<Record<string, unknown>>(event.row.eligibility_rules, {});
  if (!rules || Object.keys(rules).length === 0) {
    return ["unknown", ["No structured eligibility rules were published for this event."]];
  }
  const profile = ctx.profile;
  const failures: string[] = [];
  const unknowns: string[] = [];

  const degrees = rules.degrees as string[] | undefined;
  if (degrees && degrees.length) {
    if (profile && profile.degree) {
      if (!containsAny(profile.degree, degrees)) {
        failures.push(`Open to ${degrees.join(", ")} students only. Your degree is ${profile.degree}.`);
      }
    } else {
      unknowns.push("Your degree is not set in your profile.");
    }
  }
  const states = rules.states as string[] | undefined;
  if (states && states.length) {
    if (profile && profile.state) {
      if (!states.map(norm).includes(norm(profile.state))) failures.push(`Open to students in ${states.join(", ")} only.`);
    } else {
      unknowns.push("Your state is not set in your profile.");
    }
  }
  const countries = rules.countries as string[] | undefined;
  if (countries && countries.length) {
    if (profile && profile.country) {
      if (!countries.map(norm).includes(norm(profile.country))) failures.push(`Open to students in ${countries.join(", ")} only.`);
    } else {
      unknowns.push("Your country is not set in your profile.");
    }
  }
  const minYear = rules.min_graduation_year as number | undefined;
  const maxYear = rules.max_graduation_year as number | undefined;
  if (minYear !== undefined || maxYear !== undefined) {
    if (profile && profile.graduation_year) {
      const year = profile.graduation_year;
      if (minYear !== undefined && year < minYear) failures.push(`Graduating class of ${minYear} or later required.`);
      if (maxYear !== undefined && year > maxYear) failures.push(`Graduating class of ${maxYear} or earlier required.`);
    } else {
      unknowns.push("Your graduation year is not set in your profile.");
    }
  }
  if (rules.min_age !== undefined || rules.max_age !== undefined) {
    unknowns.push("Age restrictions exist and age is not collected in your profile.");
  }
  if (failures.length) return ["not_eligible", [...failures, ...unknowns]];
  if (unknowns.length) return ["unknown", unknowns];
  return ["eligible", ["You meet the published eligibility rules."]];
}

function eventText(event: EventRecord): string {
  const row = event.row;
  return [
    row.title,
    row.description ?? "",
    row.organizer_name,
    parseJson<string[]>(row.required_skills, []).join(" "),
    parseJson<string[]>(row.preferred_skills, []).join(" "),
    parseJson<string[]>(row.learning_outcomes, []).join(" "),
    event.categories.map((c) => c.name).join(" "),
  ].join(" ");
}

function interestAlignment(event: EventRecord, ctx: StudentContext): [number, string[]] {
  if (ctx.interests.length === 0) return [50, []];
  const text = eventText(event).toLowerCase();
  const matched = ctx.interests.filter((name) => text.includes(norm(name)));
  if (matched.length) {
    const raw = (100 * matched.length) / Math.min(ctx.interests.length, 3);
    return [Math.min(100, raw), matched];
  }
  return [5, []];
}

function skillCompatibility(event: EventRecord, ctx: StudentContext): [number, string[]] {
  const required = parseJson<string[]>(event.row.required_skills, []).filter(Boolean);
  const preferred = parseJson<string[]>(event.row.preferred_skills, []).filter(Boolean);
  const known = ctx.skillProficiencies;
  const matched: string[] = [];

  if (required.length) {
    let total = 0;
    for (const skill of required) {
      const level = known[norm(skill)];
      if (level === undefined) continue;
      matched.push(skill);
      total += 0.45 + 0.55 * ((level - 1) / 4);
    }
    return [(100 * total) / required.length, matched];
  }
  if (preferred.length) {
    let total = 0;
    for (const skill of preferred) {
      const level = known[norm(skill)];
      if (level === undefined) continue;
      matched.push(skill);
      total += 0.45 + 0.55 * ((level - 1) / 4);
    }
    const base = matched.length ? 25 : 10;
    return [Math.min(100, base + (75 * total) / preferred.length), matched];
  }
  return [50, []];
}

function learningPotential(event: EventRecord, ctx: StudentContext): [number, string[]] {
  const known = ctx.skillProficiencies;
  const interestKeys = new Set(ctx.interests.map(norm));
  const goals = new Set(ctx.goalNames.map(norm));
  const wantsGrowth = ["learn new technologies", "improve programming skills", "gain practical experience", "build projects", "build a portfolio"].some(
    (key) => goals.has(key),
  );
  const eventSkills = [
    ...parseJson<string[]>(event.row.required_skills, []),
    ...parseJson<string[]>(event.row.preferred_skills, []),
  ].filter(Boolean);
  const toLearn: string[] = [];

  if (eventSkills.length) {
    let total = 0;
    for (const skill of eventSkills) {
      const key = norm(skill);
      if (known[key] !== undefined) total += 0.15;
      else if (interestKeys.has(key)) {
        total += 1;
        toLearn.push(skill);
      } else if (wantsGrowth) {
        total += 0.6;
        toLearn.push(skill);
      } else total += 0.1;
    }
    const outcomes = parseJson<string[]>(event.row.learning_outcomes, []).filter((o) => interestKeys.has(norm(o)));
    return [100 * Math.min(1, total / eventSkills.length + 0.25 * outcomes.length), toLearn];
  }
  const outcomes = parseJson<string[]>(event.row.learning_outcomes, []);
  const matchedOutcomes = outcomes.filter((o) => interestKeys.has(norm(o)));
  if (matchedOutcomes.length) return [100, matchedOutcomes];
  if (wantsGrowth) return [45, []];
  return [25, []];
}

function experienceSuitability(event: EventRecord, ctx: StudentContext): [number, string | null, boolean] {
  const level = norm(event.row.experience_level) || "any";
  const student = ctx.studentLevel;
  if (level === "any") return [100, null, false];
  if (student === null) {
    return [level === "beginner" ? 70 : 50, level === "beginner" ? "Beginner-friendly" : null, false];
  }
  const rank: Record<string, number> = { beginner: 1, intermediate: 2, advanced: 3 };
  const diff = (rank[level] ?? 0) - (rank[student] ?? 0);
  if (diff === 0) return [100, `Suitable for your current experience level (${student}).`, false];
  if (diff === -1) return [85, "Comfortable fit; you may already know much of the basics.", false];
  if (diff === 1) {
    const goals = new Set(ctx.goalNames.map(norm));
    const wantsChallenge = ["win competitions", "improve programming skills", "learn new technologies", "build a portfolio"].some((k) => goals.has(k));
    return [wantsChallenge ? 70 : 50, "Stretch opportunity to grow beyond your current level.", true];
  }
  return [30, null, true];
}

function locationAvailability(event: EventRecord, ctx: StudentContext): [number, string[]] {
  const profile = ctx.profile;
  const explanations: string[] = [];
  const fmt = norm(event.row.format);
  if (fmt === "online") return [100, ["Online event - you can join from anywhere."]];
  const radius = profile ? profile.preferred_radius_km : 50;
  const lat = profile?.latitude ?? null;
  const lng = profile?.longitude ?? null;
  const row = event.row;

  if (lat !== null && lng !== null && row.latitude !== null && row.longitude !== null) {
    const distance = haversineKm(lat, lng, row.latitude, row.longitude);
    if (distance <= radius) {
      explanations.push(`Located within your preferred travel radius (${Math.round(distance)} km away).`);
      return [100 - 40 * (distance / Math.max(radius, 1)), explanations];
    }
    const over = distance - radius;
    return [Math.max(0, 60 - 60 * (over / Math.max(radius, 1))), explanations];
  }
  if (profile?.city && row.city && norm(profile.city) === norm(row.city)) return [100, [`In your city (${row.city}).`]];
  if (profile?.state && row.state && norm(profile.state) === norm(row.state)) return [80, [`In your state (${row.state}).`]];
  if (profile?.country && row.country && norm(profile.country) === norm(row.country)) return [60, [`In your country (${row.country}).`]];
  if (!profile || !(profile.city || profile.state)) return [50, []];
  return [15, []];
}

function preferences(event: EventRecord, ctx: StudentContext): number {
  const profile = ctx.profile;
  if (!profile) return 50;
  const row = event.row;
  let total = 0;
  let passed = 0;

  const formats = parseJson<string[]>(profile.preferred_formats, []);
  if (formats.length) {
    total += 1;
    if (formats.map(norm).includes(norm(row.format))) passed += 1;
  }
  if (profile.free_only) {
    total += 1;
    if (Number(row.registration_fee || 0) === 0) passed += 1;
  }
  const teamMode = norm(profile.preferred_team_mode || "any");
  if (teamMode === "individual") {
    total += 1;
    if ((row.min_team_size ?? 1) <= 1) passed += 1;
  } else if (teamMode === "team") {
    total += 1;
    if ((row.max_team_size ?? 1) >= 2) passed += 1;
  }
  const prefCategories = parseJson<string[]>(profile.preferred_categories, []);
  if (prefCategories.length) {
    total += 1;
    const slugs = new Set(eventCategorySlugs(event));
    if (prefCategories.some((slug) => slugs.has(slug))) passed += 1;
  }
  const prefLevels = parseJson<string[]>(profile.preferred_levels, []);
  if (prefLevels.length && ["beginner", "intermediate", "advanced"].includes(norm(row.experience_level))) {
    total += 1;
    if (prefLevels.map(norm).includes(norm(row.experience_level))) passed += 1;
  }
  const maxDays = profile.preferred_max_duration_days;
  const start = parseDate(row.event_start);
  const end = parseDate(row.event_end);
  if (maxDays && start && end) {
    total += 1;
    if ((end.getTime() - start.getTime()) / 86400000 <= maxDays) passed += 1;
  }
  if (total === 0) return 100;
  return (100 * passed) / total;
}

export function scoreEvent(event: EventRecord, ctx: StudentContext): MatchResult {
  const explanations: string[] = [];
  const row = event.row;
  const [iScore, matchedInterests] = interestAlignment(event, ctx);
  const [sScore, matchedSkills] = skillCompatibility(event, ctx);
  const [lScore, toLearn] = learningPotential(event, ctx);
  const [xScore, experienceNote, isStretch] = experienceSuitability(event, ctx);
  const [eligibility, eligibilityReasons] = evaluateEligibility(event, ctx);
  const [gScore, locationNotes] = locationAvailability(event, ctx);
  const pScore = preferences(event, ctx);

  const eScore = eligibility === "eligible" ? 100 : eligibility === "unknown" ? 50 : 0;

  if (matchedInterests.length) explanations.push(`Aligns with your ${matchedInterests.slice(0, 3).join(", ")} interests.`);
  if (matchedSkills.length) explanations.push(`Matches your ${matchedSkills.slice(0, 4).join(", ")} skills.`);
  if (experienceNote) explanations.push(experienceNote);
  if (toLearn.length) explanations.push(`Helps you develop ${toLearn.slice(0, 3).join(", ")} skills.`);
  explanations.push(...locationNotes);
  if (norm(row.experience_level) === "beginner" && (ctx.studentLevel === null || ctx.studentLevel === "beginner")) {
    explanations.push("Beginner-friendly participation is available.");
  }
  const deadline = parseDate(row.registration_deadline);
  const now = Date.now();
  const closingSoon = deadline ? deadline.getTime() - now >= 0 && deadline.getTime() - now <= 7 * 86400000 : false;
  if (closingSoon) explanations.push("Registration closes soon.");
  if (eligibility === "unknown" && eligibilityReasons.length) {
    explanations.push("Eligibility needs confirmation: " + eligibilityReasons[0]);
  }
  if (explanations.length === 0) explanations.push("Relevant technology opportunity based on your profile.");

  const round1 = (v: number) => Math.round(v * 10) / 10;
  const breakdown: Record<string, number> = {
    interest_alignment: round1(iScore),
    skill_compatibility: round1(sScore),
    learning_potential: round1(lScore),
    experience_suitability: round1(xScore),
    eligibility_match: round1(eScore),
    location_availability: round1(gScore),
    preferences: round1(pScore),
  };
  const totalRaw = Object.keys(WEIGHTS).reduce((sum, key) => sum + WEIGHTS[key] * breakdown[key], 0);
  const total = round1(Math.max(0, Math.min(100, totalRaw)));

  const isNearby = ["offline", "hybrid"].includes(norm(row.format)) && gScore >= 85;
  let recType = "general";
  if (closingSoon && total >= 65 && iScore >= 50) recType = "high_priority";
  else if (sScore >= 60 && iScore >= 50) recType = "best_skill_match";
  else if (lScore >= 60 && toLearn.length) recType = "skill_growth";
  else if (isStretch) recType = "stretch";
  else if (isNearby) recType = "nearby";

  return {
    score: total,
    breakdown,
    recommendation_type: recType,
    explanations,
    eligibility,
    eligibility_reasons: eligibilityReasons,
  };
}

export function feedbackAdjustments(events: EventRecord[], feedbackRows: FeedbackRow[]): { excluded: Set<string>; deltas: Record<string, number> } {
  const excluded = new Set<string>();
  const deltas: Record<string, number> = {};
  const byEvent = new Map<string, string>();
  for (const fb of feedbackRows) byEvent.set(fb.event_id, fb.feedback_type);
  const categoryProfiles: Record<string, number[]> = {};

  for (const event of events) {
    const fb = byEvent.get(event.row.id);
    if (!fb) continue;
    if (EXCLUDING_FEEDBACK.has(fb)) {
      excluded.add(event.row.id);
      continue;
    }
    if (fb === "interested") deltas[event.row.id] = (deltas[event.row.id] ?? 0) + 5;
    else if (PENALTIES[fb]) deltas[event.row.id] = (deltas[event.row.id] ?? 0) - PENALTIES[fb];
    const delta = CATEGORY_FEEDBACK_DELTA[fb];
    if (delta) {
      for (const slug of eventCategorySlugs(event)) {
        (categoryProfiles[slug] ??= []).push(delta);
      }
    }
  }
  const categoryDelta: Record<string, number> = {};
  for (const [slug, values] of Object.entries(categoryProfiles)) {
    categoryDelta[slug] = values.reduce((a, b) => a + b, 0) / values.length;
  }
  for (const event of events) {
    if (excluded.has(event.row.id)) continue;
    const extra = Math.max(-10, Math.min(10, eventCategorySlugs(event).reduce((sum, slug) => sum + (categoryDelta[slug] ?? 0), 0)));
    if (extra) deltas[event.row.id] = (deltas[event.row.id] ?? 0) + extra;
  }
  return { excluded, deltas };
}

export type { EventRow, ProfileRow, UserRow };
