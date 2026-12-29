// Live discovery ported to Cloudflare Workers: fetch public sources, normalize, upsert into D1.

import type { D1Database, D1PreparedStatement } from "./d1";
import { newId, nowIso, parseDate } from "./models";

export interface RawEvent {
  source_name: string;
  source_event_id: string;
  source_url: string;
  title: string;
  organizer_name: string;
  event_type: string;
  format: string;
  description: string;
  registration_url: string | null;
  official_website: string | null;
  organizer_website: string | null;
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
  eligibility_rules: Record<string, unknown>;
  themes: string[];
  banner_url: string | null;
  raw: Record<string, unknown>;
}

const USER_AGENT = "HackRadarBot/1.0 (+https://github.com/yasinsk23/hackradar; student-opportunity-discovery)";

function emptyRaw(partial: Partial<RawEvent> & Pick<RawEvent, "source_name" | "source_event_id" | "source_url" | "title" | "organizer_name">): RawEvent {
  return {
    event_type: "hackathon",
    format: "online",
    description: "",
    registration_url: null,
    official_website: null,
    organizer_website: null,
    registration_start: null,
    registration_deadline: null,
    event_start: null,
    event_end: null,
    timezone: "UTC",
    venue_name: null,
    city: null,
    state: null,
    country: null,
    latitude: null,
    longitude: null,
    registration_fee: 0,
    currency: "USD",
    prize_pool: null,
    prize_currency: "USD",
    min_team_size: null,
    max_team_size: null,
    eligibility: null,
    eligibility_rules: {},
    themes: [],
    banner_url: null,
    raw: {},
    ...partial,
  };
}

// ---------------------------------------------------------------------------
// Normalization helpers
// ---------------------------------------------------------------------------

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

const ISO_COUNTRIES: Record<string, string> = {
  AE: "United Arab Emirates", AT: "Austria", AU: "Australia", BD: "Bangladesh", BE: "Belgium", BR: "Brazil", CA: "Canada",
  CH: "Switzerland", CN: "China", CZ: "Czechia", DE: "Germany", DK: "Denmark", EG: "Egypt", ES: "Spain", FI: "Finland",
  FR: "France", GB: "United Kingdom", GH: "Ghana", ID: "Indonesia", IE: "Ireland", IL: "Israel", IN: "India", IT: "Italy",
  JP: "Japan", KE: "Kenya", KR: "South Korea", LK: "Sri Lanka", MX: "Mexico", MY: "Malaysia", NG: "Nigeria", NL: "Netherlands",
  NO: "Norway", NP: "Nepal", NZ: "New Zealand", PH: "Philippines", PK: "Pakistan", PL: "Poland", PT: "Portugal", RO: "Romania",
  SA: "Saudi Arabia", SE: "Sweden", SG: "Singapore", TH: "Thailand", TR: "Turkey", UA: "Ukraine", US: "United States",
  VN: "Vietnam", ZA: "South Africa",
};

const TOPIC_RULES: Array<[RegExp, string | null, string[]]> = [
  [/\b(ai|artificial intelligence|machine learning|ml|deep learning|neural network)\b/, "ai-ml", ["Artificial Intelligence", "Machine Learning"]],
  [/\b(generative ai|genai|llm|large language model|chatgpt|gpt|prompt engineering)\b/, "ai-ml", ["Generative AI", "Artificial Intelligence"]],
  [/\b(nlp|natural language processing)\b/, "ai-ml", ["Natural Language Processing"]],
  [/\b(computer vision|opencv|image recognition)\b/, "ai-ml", ["Computer Vision"]],
  [/\b(pytorch|tensorflow)\b/, "ai-ml", []],
  [/\b(web|frontend|front-end|full[- ]stack|website|html|css)\b/, "web-dev", ["HTML/CSS"]],
  [/\b(react|next\.?js)\b/, "web-dev", ["React"]],
  [/\b(node\.?js)\b/, "web-dev", ["Node.js"]],
  [/\b(django|fastapi|flask)\b/, "web-dev", []],
  [/\b(android)\b/, "mobile", ["Android Development"]],
  [/\b(ios|swiftui|swift)\b/, "mobile", ["iOS Development"]],
  [/\b(flutter)\b/, "mobile", ["Flutter"]],
  [/\b(data science|data analytics|pandas|data analysis)\b/, "data", ["Data Science", "Data Analytics"]],
  [/\b(data engineering|big data|spark|hadoop)\b/, "data", ["Data Engineering", "Big Data"]],
  [/\b(postgres(ql)?|mysql|mongodb|sql|database)\b/, "data", ["PostgreSQL"]],
  [/\b(cyber|security|infosec|ctf|capture the flag|penetration)\b/, "cybersecurity", ["Cybersecurity"]],
  [/\b(networking)\b/, "cybersecurity", ["Networking"]],
  [/\b(cloud|aws|azure|gcp|google cloud)\b/, "cloud-devops", ["Cloud Computing"]],
  [/\b(devops|ci\/cd|docker)\b/, "cloud-devops", ["DevOps", "Docker"]],
  [/\b(kubernetes|k8s)\b/, "cloud-devops", ["Kubernetes"]],
  [/\b(linux)\b/, "cloud-devops", ["Linux"]],
  [/\b(blockchain|web3|ethereum|solana|smart contract|defi|nft)\b/, "blockchain-web3", ["Blockchain", "Web3"]],
  [/\b(robot(ics)?|ros)\b/, "robotics-iot", ["Robotics"]],
  [/\b(iot|internet of things|arduino|raspberry pi|esp32|embedded|hardware)\b/, "robotics-iot", ["Internet of Things", "Embedded Systems", "Arduino"]],
  [/\b(ar\/vr|augmented reality|virtual reality|xr|metaverse)\b/, "robotics-iot", []],
  [/\b(game dev(elopment)?|gamedev|unity|unreal)\b/, "game-dev", []],
  [/\b(competitive programming|algorithm|data structures|leetcode)\b/, "competitive-programming", []],
  [/\b(python)\b/, null, ["Python"]],
  [/\b(javascript|js)\b/, null, ["JavaScript"]],
  [/\b(typescript)\b/, null, ["TypeScript"]],
  [/\b(java)\b/, null, ["Java"]],
  [/\bc\+\+\b|\bcpp\b/, null, ["C++"]],
  [/\brust\b/, null, ["Rust"]],
  [/\bgolang\b/, null, ["Go"]],
  [/\bkotlin\b/, null, ["Kotlin"]],
  [/\b(git|open source|github)\b/, null, ["Git"]],
];

const THEME_CATEGORY_MAP: Record<string, string> = {
  ai: "ai-ml", "machine learning/ai": "ai-ml", "artificial intelligence": "ai-ml", "ar/vr": "robotics-iot", web: "web-dev",
  databases: "data", "data science": "data", gaming: "game-dev", "game development": "game-dev", cybersecurity: "cybersecurity",
  blockchain: "blockchain-web3", "crypto/blockchain": "blockchain-web3", web3: "blockchain-web3", mobile: "mobile",
  robotics: "robotics-iot", hardware: "robotics-iot", iot: "robotics-iot", cloud: "cloud-devops", devops: "cloud-devops",
  fintech: "other", healthtech: "other", education: "other", "social good": "other", "open ended": "other",
};

export function slugify(value: string, maxLength = 70): string {
  const ascii = value.normalize("NFKD").replace(/[^\x00-\x7F]/g, "");
  return ascii.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase().slice(0, maxLength).replace(/-+$/g, "") || "event";
}

export function stripHtml(value: string | null | undefined): string {
  return (value ?? "").replace(/<[^>]+>/g, "");
}

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)));
}

export function cleanText(value: string | null | undefined, limit = 4000): string {
  if (!value) return "";
  const text = value.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n");
  return text.trim().slice(0, limit);
}

export function cleanMarkdown(value: string | null | undefined, limit = 4000): string {
  let text = value ?? "";
  text = text.replace(/<[^>]+>/g, " ");
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, " ");
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  text = text.replace(/[*_`#>]+/g, " ");
  return cleanText(text, limit);
}

export function parseIso(value: string | null | undefined): string | null {
  if (!value || typeof value !== "string") return null;
  const text = value.trim();
  const date = new Date(text.includes("T") || text.includes(" ") ? text : `${text}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  // Strings without a timezone are treated as UTC, like the Python backend does.
  const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text);
  if (!hasTz && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) {
    return new Date(`${text}Z`).toISOString();
  }
  return date.toISOString();
}

export function parseDevpostDates(value: string | null | undefined): [string | null, string | null] {
  if (!value) return [null, null];
  const year = new Date().getUTCFullYear();
  const rangeMatch = /([A-Za-z]{3})[a-z]*\s+(\d{1,2})\s*[-\u2013]\s*(\d{1,2})(?:,\s*(\d{4}))?\s*$/.exec(value);
  const build = (y: number, m: number, d: number, end = false) => {
    const dt = new Date(Date.UTC(y, m - 1, d, end ? 23 : 0, end ? 59 : 0, end ? 59 : 0));
    if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    return dt.toISOString();
  };
  if (rangeMatch) {
    const month = MONTHS[rangeMatch[1].toLowerCase()];
    const y = rangeMatch[4] ? Number(rangeMatch[4]) : year;
    if (month) {
      const start = build(y, month, Number(rangeMatch[2]));
      const end = build(y, month, Number(rangeMatch[3]), true);
      if (start && end) return [start, end];
    }
  }
  const tokens = [...value.matchAll(/([A-Za-z]{3})[a-z]*\s+(\d{1,2})(?:,\s*(\d{4}))?/g)].slice(0, 2);
  if (tokens.length === 0) return [null, null];
  const parsed: Array<[number, number, number | null]> = [];
  for (const token of tokens) {
    const month = MONTHS[token[1].toLowerCase()];
    if (!month) return [null, null];
    parsed.push([month, Number(token[2]), token[3] ? Number(token[3]) : null]);
  }
  if (parsed.length === 1) {
    const [m, d, y] = parsed[0];
    const start = build(y ?? year, m, d);
    if (!start) return [null, null];
    return [start, new Date(new Date(start).setUTCHours(23, 59, 59, 0)).toISOString()];
  }
  let [[m1, d1, y1], [m2, d2, y2]] = parsed;
  if (y1 === null && y2 === null) {
    y1 = y2 = year;
  } else if (y1 === null) {
    y1 = y2!;
    if (m1 * 100 + d1 > m2 * 100 + d2) y1 -= 1;
  } else if (y2 === null) {
    y2 = y1;
    if (m2 * 100 + d2 < m1 * 100 + d1) y2 += 1;
  }
  const start = build(y1, m1, d1);
  const end = build(y2!, m2, d2, true);
  if (!start || !end || end < start) return [null, null];
  return [start, end];
}

export function parsePrize(value: string | null | undefined): number | null {
  if (!value) return null;
  const text = stripHtml(value);
  const match = /\d[\d,]*(?:\.\d+)?/.exec(text);
  if (!match) return null;
  const amount = Number(match[0].replace(/,/g, ""));
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

export function normalizeCountry(value: string | null | undefined): string | null {
  if (!value) return null;
  const text = value.trim();
  if (!text) return null;
  if (text.length === 2) return ISO_COUNTRIES[text.toUpperCase()] ?? text.toUpperCase();
  return text;
}

function inferTopics(text: string, validSkills: Set<string>, validCategories: Set<string>): [string[], string[]] {
  const lowered = (text || "").toLowerCase();
  const categories: string[] = [];
  const skills: string[] = [];
  for (const [pattern, category, ruleSkills] of TOPIC_RULES) {
    if (!pattern.test(lowered)) continue;
    if (category && validCategories.has(category) && !categories.includes(category)) categories.push(category);
    for (const skill of ruleSkills) {
      if (validSkills.has(skill) && !skills.includes(skill)) skills.push(skill);
    }
  }
  return [categories, skills];
}

function themesToCategories(themes: string[], validCategories: Set<string>): string[] {
  const slugs: string[] = [];
  for (const theme of themes || []) {
    const key = (theme || "").trim().toLowerCase().replace(/\s+/g, " ");
    if (!key) continue;
    let slug: string | undefined = THEME_CATEGORY_MAP[key];
    if (!slug) {
      const [inferred] = inferTopics(theme, new Set(), validCategories);
      slug = inferred[0];
    }
    if (slug && validCategories.has(slug) && !slugs.includes(slug)) slugs.push(slug);
  }
  return slugs;
}

function inferLevel(text: string): string {
  const lowered = (text || "").toLowerCase();
  if (/\b(beginner|beginner[- ]friendly|first[- ]time|no (prior |coding )?experience|newbies|novice|high school)\b/.test(lowered)) return "beginner";
  if (/\b(advanced|expert|senior|research)\b/.test(lowered)) return "advanced";
  return "any";
}

function registrationStatus(now: Date, deadline: string | null, start: string | null = null): string {
  const dl = parseDate(deadline);
  if (dl) {
    if (dl.getTime() <= now.getTime()) return "closed";
    if (dl.getTime() - now.getTime() <= 3 * 86400000) return "closing_soon";
  }
  const st = parseDate(start);
  if (st && st.getTime() > now.getTime()) return "not_open";
  return "open";
}

// ---------------------------------------------------------------------------
// Source adapters
// ---------------------------------------------------------------------------

async function fetchJson(url: string, timeoutMs = 12000): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json, text/plain, */*", "Accept-Language": "en-US,en;q=0.9" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const data = (await res.json()) as unknown;
  if (!data || typeof data !== "object") throw new Error(`Unexpected JSON shape from ${url}`);
  return data as Record<string, unknown>;
}

async function fetchText(url: string, timeoutMs = 12000): Promise<string> {
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml", "Accept-Language": "en-US,en;q=0.9" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

type Item = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v : v === null || v === undefined ? "" : String(v));
const asList = (v: unknown): Item[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as Item[]) : []);
const themeNames = (v: unknown): string[] =>
  asList(v).map((t) => str(t.name).trim()).filter(Boolean);

async function fetchDevpost(): Promise<RawEvent[]> {
  const events: RawEvent[] = [];
  let page = 1;
  let totalPages = 1;
  while (page <= Math.min(totalPages, 4)) {
    const data = await fetchJson(`https://devpost.com/api/hackathons?status%5B%5D=open&page=${page}`);
    const hackathons = asList(data.hackathons);
    const meta = (data.meta ?? {}) as Item;
    const total = Number(meta.total_count ?? 0);
    const perPage = Number(meta.per_page ?? hackathons.length ?? 1);
    totalPages = total ? Math.max(1, Math.ceil(total / perPage)) : 1;
    for (const item of hackathons) {
      const title = str(item.title).trim();
      const url = str(item.url).trim();
      if (!title || !url) continue;
      const organizer = str(item.organization_name).trim() || "Devpost community";
      const themes = themeNames(item.themes);
      const location = str((item.displayed_location as Item | undefined)?.location ?? "Online").trim() || "Online";
      const online = location.toLowerCase() === "online";
      const [start, end] = parseDevpostDates(str(item.submission_period_dates));
      const prize = parsePrize(str(item.prize_amount));
      const thumb = str(item.thumbnail_url).trim();
      const banner = thumb.startsWith("//") ? `https:${thumb}` : thumb || null;
      let city: string | null = null;
      let state: string | null = null;
      let country: string | null = null;
      if (!online) {
        const parts = location.split(",").map((p) => p.trim()).filter(Boolean);
        if (parts.length) {
          city = parts[0];
          if (parts.length >= 2) state = parts[1];
          if (parts.length >= 3) country = parts[parts.length - 1];
        }
      }
      const themeText = themes.join(", ");
      let description = `${title} is a challenge on Devpost hosted by ${organizer}.`;
      if (themeText) description += ` Themes: ${themeText}.`;
      description += " See the official page for rules, requirements and prizes.";
      let eligibility: string | null = str(item.eligibility_requirement_invite_only_description).trim() || null;
      if (item.invite_only && !eligibility) eligibility = "Invite only. Check the official page for entry details.";
      events.push(
        emptyRaw({
          source_name: "devpost",
          source_event_id: str(item.id),
          source_url: url,
          title,
          organizer_name: organizer,
          format: online ? "online" : "offline",
          description,
          registration_url: url,
          official_website: url,
          organizer_website: "https://devpost.com",
          registration_deadline: end,
          event_start: start,
          event_end: end,
          timezone: "UTC",
          city,
          state,
          country,
          prize_pool: prize,
          prize_currency: "USD",
          eligibility,
          themes,
          banner_url: banner,
          raw: { id: item.id, url, open_state: item.open_state, themes, submission_period_dates: item.submission_period_dates, organization_name: item.organization_name },
        }),
      );
    }
    if (hackathons.length < perPage) break;
    page += 1;
  }
  return events;
}

const toFloat = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

async function fetchDevfolio(): Promise<RawEvent[]> {
  const events: RawEvent[] = [];
  let page = 1;
  let pages = 1;
  while (page <= Math.min(pages, 4)) {
    const data = await fetchJson(`https://api.devfolio.co/api/hackathons?filter=application_open&page=${page}`);
    const items = asList(data.result);
    pages = Number(data.pages ?? 1) || 1;
    for (const item of items) {
      const name = str(item.name).trim();
      const slug = str(item.slug).trim();
      if (!name || !slug) continue;
      const setting = (item.hackathon_setting ?? {}) as Item;
      const subdomain = str(setting.subdomain || slug).trim();
      const registrationUrl = `https://${subdomain}.devfolio.co/`;
      let site = str(setting.site).trim() || null;
      if (site && !/^https?:\/\//.test(site)) site = `https://${site}`;
      const isOnline = Boolean(item.is_online);
      const isHybrid = Boolean(setting.is_hybrid);
      const fmt = isHybrid ? "hybrid" : isOnline ? "online" : "offline";
      let country = normalizeCountry(str(item.country));
      let city: string | null = str(item.city).trim() || null;
      let state: string | null = str(item.state).trim() || null;
      let latitude = toFloat(setting.location_latitude);
      let longitude = toFloat(setting.location_longitude);
      if (fmt === "online") {
        city = state = country = null;
        latitude = longitude = null;
      }
      const themes = themeNames(item.themes);
      const tagline = cleanText(str(item.tagline), 300);
      const description = cleanMarkdown(str(item.desc)) || tagline || `${name} is a hackathon listed on Devfolio.`;
      const currency = country === "India" ? "INR" : "USD";
      events.push(
        emptyRaw({
          source_name: "devfolio",
          source_event_id: str(item.uuid) || slug,
          source_url: `https://devfolio.co/hackathons/${slug}`,
          title: name,
          organizer_name: "Devfolio community",
          format: fmt,
          description,
          registration_url: registrationUrl,
          official_website: site || registrationUrl,
          organizer_website: site,
          registration_start: parseIso(str(setting.reg_starts_at)),
          registration_deadline: parseIso(str(setting.reg_ends_at)),
          event_start: parseIso(str(item.starts_at)),
          event_end: parseIso(str(item.ends_at)),
          timezone: str(item.timezone).trim() || "UTC",
          city,
          state,
          country,
          latitude,
          longitude,
          currency,
          prize_currency: currency,
          min_team_size: item.team_min ? Number(item.team_min) || null : null,
          max_team_size: item.team_size ? Number(item.team_size) || null : null,
          themes,
          banner_url: str(item.cover_img).trim() || null,
          raw: { uuid: item.uuid, slug, subdomain, is_online: isOnline, is_hybrid: isHybrid, themes, tagline },
        }),
      );
    }
    if (page >= pages || items.length === 0) break;
    page += 1;
  }
  return events;
}

async function fetchMlh(): Promise<RawEvent[]> {
  const page = await fetchText("https://mlh.io/events");
  const events: RawEvent[] = [];
  const seen = new Set<string>();
  const blocks = page.split(/(?=<a\s[^>]*itemType="https:\/\/schema\.org\/Event")/).slice(1);
  const meta = (block: string, prop: string): string | null => {
    const m =
      new RegExp(`<meta\\s+itemProp="${prop}"\\s+content="([^"]*)"`).exec(block) ??
      new RegExp(`<meta\\s+content="([^"]*)"\\s+itemProp="${prop}"`).exec(block);
    return m ? decodeEntities(m[1]) : null;
  };
  for (const block of blocks) {
    const nameMatch = /<h4[^>]*>([\s\S]*?)<\/h4>/.exec(block);
    const title = nameMatch ? cleanText(decodeEntities(stripHtml(decodeEntities(nameMatch[1]))), 200) : "";
    if (!title) continue;
    const href = /^<a\s[^>]*href="([^"]+)"/.exec(block);
    let url = (meta(block, "url") ?? (href ? decodeEntities(href[1]) : "")).trim();
    if (!/^https?:\/\//.test(url)) continue;
    url = url.split("?utm_")[0].trim();
    const start = parseIso(meta(block, "startDate"));
    const end = parseIso(meta(block, "endDate"));
    const mode = (meta(block, "eventAttendanceMode") ?? "").toLowerCase();
    const fmt = mode.includes("online") ? "online" : mode.includes("mixed") ? "hybrid" : "offline";
    let city: string | null = cleanText(decodeEntities(meta(block, "addressLocality") ?? ""), 120) || null;
    let state: string | null = cleanText(decodeEntities(meta(block, "addressRegion") ?? ""), 120) || null;
    let country = normalizeCountry(decodeEntities(meta(block, "addressCountry") ?? ""));
    if (fmt === "online") city = state = country = null;
    const slug = slugify(title);
    const day = start ? start.slice(0, 10) : "event";
    const sourceEventId = `${slug}-${day}`;
    if (seen.has(sourceEventId)) continue;
    seen.add(sourceEventId);
    events.push(
      emptyRaw({
        source_name: "mlh",
        source_event_id: sourceEventId,
        source_url: url,
        title,
        organizer_name: "MLH member event",
        format: fmt,
        description: `${title} is a student hackathon listed on Major League Hacking (MLH). Check the official event page for registration, venue and schedule.`,
        registration_url: url,
        official_website: url,
        organizer_website: "https://mlh.io",
        event_start: start,
        event_end: end,
        timezone: "UTC",
        city,
        state,
        country,
        eligibility: "Open to students. Check the official event page for eligibility rules.",
        banner_url: meta(block, "image")?.trim() || null,
        raw: { url, attendance: mode, is_accessible_for_free: meta(block, "isAccessibleForFree") },
      }),
    );
  }
  return events;
}

async function fetchCodeforces(): Promise<RawEvent[]> {
  const data = await fetchJson("https://codeforces.com/api/contest.list?gym=false");
  if (data.status !== "OK") throw new Error(`Codeforces API error: ${str(data.comment).slice(0, 200)}`);
  const kinds: Record<string, string> = { CF: "Codeforces round", ICPC: "ICPC-style contest", IOI: "IOI-style contest" };
  const events: RawEvent[] = [];
  for (const contest of asList(data.result)) {
    if (contest.phase !== "BEFORE") continue;
    const id = contest.id;
    const startTs = Number(contest.startTimeSeconds ?? 0);
    const title = str(contest.name).trim();
    if (!id || !startTs || !title) continue;
    const start = new Date(startTs * 1000).toISOString();
    const duration = Number(contest.durationSeconds ?? 0);
    const end = duration > 0 ? new Date((startTs + duration) * 1000).toISOString() : null;
    const hours = duration > 0 ? Math.round((duration / 3600) * 10) / 10 : null;
    const kind = kinds[str(contest.type)] ?? "programming contest";
    const url = `https://codeforces.com/contests/${id}`;
    let description = `${title} is an online ${kind} on Codeforces.`;
    if (hours) description += ` Contest duration: ${hours} hours.`;
    description += " Register on the official contest page.";
    events.push(
      emptyRaw({
        source_name: "codeforces",
        source_event_id: String(id),
        source_url: url,
        title,
        organizer_name: "Codeforces",
        event_type: "coding_competition",
        format: "online",
        description,
        registration_url: url,
        official_website: url,
        organizer_website: "https://codeforces.com",
        registration_deadline: start,
        event_start: start,
        event_end: end,
        timezone: "UTC",
        min_team_size: 1,
        max_team_size: 1,
        eligibility: "Open to registered Codeforces users. Check the division rules on the contest page.",
        themes: ["Competitive Programming"],
        raw: { id, type: contest.type, phase: contest.phase, durationSeconds: duration },
      }),
    );
  }
  return events;
}

// ---------------------------------------------------------------------------
// Ingestion pipeline
// ---------------------------------------------------------------------------

const UPDATABLE_FIELDS = [
  "title", "description", "organizer_name", "organizer_website", "event_type", "format", "registration_status",
  "registration_url", "official_website", "registration_start", "registration_deadline", "event_start", "event_end",
  "timezone", "venue_name", "city", "state", "country", "latitude", "longitude", "registration_fee", "currency",
  "prize_pool", "prize_currency", "min_team_size", "max_team_size", "eligibility", "eligibility_rules",
  "required_skills", "preferred_skills", "experience_level", "learning_outcomes", "banner_url",
] as const;

const normalizedUrl = (url: string | null | undefined): string | null => (url ? url.trim().replace(/\/+$/, "").toLowerCase() : null);

function prepareEvent(raw: RawEvent, validSkills: Set<string>, validCategories: Set<string>, now: Date): Record<string, unknown> {
  const text = [raw.title, raw.description || "", (raw.themes || []).join(" ")].join(" ");
  const [inferredCategories, inferredSkills] = inferTopics(text, validSkills, validCategories);
  const categories: string[] = [];
  for (const slug of [...themesToCategories(raw.themes || [], validCategories), ...inferredCategories]) {
    if (!categories.includes(slug)) categories.push(slug);
  }
  let status = registrationStatus(now, raw.registration_deadline, raw.registration_start);
  const end = parseDate(raw.event_end);
  if (end && end.getTime() <= now.getTime()) status = "completed";
  return {
    title: raw.title.trim().slice(0, 300),
    description: cleanText(raw.description),
    organizer_name: (raw.organizer_name || raw.source_name).trim().slice(0, 200),
    organizer_website: raw.organizer_website,
    event_type: raw.event_type,
    format: raw.format,
    status: "published",
    registration_status: status,
    registration_url: raw.registration_url || raw.official_website,
    official_website: raw.official_website || raw.registration_url,
    registration_start: raw.registration_start,
    registration_deadline: raw.registration_deadline,
    event_start: raw.event_start,
    event_end: raw.event_end,
    timezone: raw.timezone || "UTC",
    venue_name: raw.venue_name,
    city: raw.city || null,
    state: raw.state || null,
    country: raw.country || null,
    latitude: raw.latitude,
    longitude: raw.longitude,
    registration_fee: raw.registration_fee || 0,
    currency: raw.currency || "USD",
    prize_pool: raw.prize_pool,
    prize_currency: raw.prize_currency || raw.currency || "USD",
    min_team_size: raw.min_team_size,
    max_team_size: raw.max_team_size,
    eligibility: raw.eligibility,
    eligibility_rules: JSON.stringify(raw.eligibility_rules || {}),
    required_skills: "[]",
    preferred_skills: JSON.stringify(inferredSkills.slice(0, 8)),
    experience_level: inferLevel(text),
    learning_outcomes: JSON.stringify(inferredSkills.slice(0, 5)),
    banner_url: raw.banner_url,
    _categories: categories,
  };
}

function eventValues(payload: Record<string, unknown>): unknown[] {
  return [
    payload.title, payload.description, payload.organizer_name, payload.organizer_website, payload.event_type, payload.format,
    payload.status, payload.registration_status, payload.registration_url, payload.official_website, payload.registration_start,
    payload.registration_deadline, payload.event_start, payload.event_end, payload.timezone, payload.venue_name, payload.city,
    payload.state, payload.country, payload.latitude, payload.longitude, payload.registration_fee, payload.currency,
    payload.prize_pool, payload.prize_currency, payload.min_team_size, payload.max_team_size, payload.eligibility,
    payload.eligibility_rules, payload.required_skills, payload.preferred_skills, payload.experience_level,
    payload.learning_outcomes, payload.banner_url,
  ];
}

const EVENT_COLUMNS = [
  "title", "description", "organizer_name", "organizer_website", "event_type", "format", "status", "registration_status",
  "registration_url", "official_website", "registration_start", "registration_deadline", "event_start", "event_end", "timezone",
  "venue_name", "city", "state", "country", "latitude", "longitude", "registration_fee", "currency", "prize_pool",
  "prize_currency", "min_team_size", "max_team_size", "eligibility", "eligibility_rules", "required_skills",
  "preferred_skills", "experience_level", "learning_outcomes", "banner_url",
];

async function flush(db: D1Database, statements: D1PreparedStatement[]): Promise<void> {
  for (let i = 0; i < statements.length; i += 40) {
    const chunk = statements.slice(i, i + 40);
    if (chunk.length) await db.batch(chunk);
  }
  statements.length = 0;
}

async function checkLink(url: string): Promise<{ ok: boolean; status: number | null; error: string | null }> {
  try {
    const parsed = new URL(url);
    if (!/^https?:$/.test(parsed.protocol)) return { ok: false, status: null, error: "Not an http(s) URL" };
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
      return { ok: false, status: null, error: "Not a public URL" };
    }
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml,*/*;q=0.8", Range: "bytes=0-2047" },
      redirect: "follow",
      signal: AbortSignal.timeout(6000),
    });
    return { ok: res.status >= 200 && res.status < 400, status: res.status, error: res.ok ? null : `HTTP ${res.status}` };
  } catch (error) {
    return { ok: false, status: null, error: String(error).slice(0, 200) };
  }
}

export interface DiscoveryStats {
  discovered: number;
  updated: number;
  unchanged: number;
  linkChecked: number;
  needsReview: number;
  errors: string[];
}

type Adapter = { name: string; fetch: () => Promise<RawEvent[]> };
const ADAPTERS: Adapter[] = [
  { name: "devpost", fetch: fetchDevpost },
  { name: "devfolio", fetch: fetchDevfolio },
  { name: "mlh", fetch: fetchMlh },
  { name: "codeforces", fetch: fetchCodeforces },
];

export async function runDiscovery(db: D1Database, opts: { maxLinkChecks?: number } = {}): Promise<DiscoveryStats> {
  const now = new Date();
  const nowStr = now.toISOString();
  const stats: DiscoveryStats = { discovered: 0, updated: 0, unchanged: 0, linkChecked: 0, needsReview: 0, errors: [] };
  const validSkills = new Set((await db.prepare("SELECT name FROM skills").all<{ name: string }>()).results.map((r) => r.name));
  const categoryRows = (await db.prepare("SELECT id, slug FROM event_category_defs").all<{ id: string; slug: string }>()).results;
  const categories = new Map(categoryRows.map((c) => [c.slug, c.id]));
  const validCategories = new Set(categories.keys());

  const fetched = await Promise.allSettled(ADAPTERS.map((adapter) => adapter.fetch()));
  const statements: D1PreparedStatement[] = [];
  let remainingChecks = Math.max(0, opts.maxLinkChecks ?? 24);
  const toCheck: Array<{ id: string; url: string }> = [];

  for (let i = 0; i < ADAPTERS.length; i += 1) {
    const adapter = ADAPTERS[i];
    const result = fetched[i];
    const scanId = newId();
    if (result.status === "rejected") {
      const message = String(result.reason).slice(0, 1000);
      stats.errors.push(`${adapter.name}: ${message.slice(0, 300)}`);
      await db
        .prepare("INSERT INTO source_scans (id, source_name, started_at, completed_at, status, error_message) VALUES (?, ?, ?, ?, 'failed', ?)")
        .bind(scanId, adapter.name, nowStr, nowStr, message)
        .run();
      continue;
    }
    const rawEvents = result.value;
    const seenUrls = new Set<string>();
    let discovered = 0;
    let updated = 0;
    let unchanged = 0;
    let rejected = 0;

    for (const raw of rawEvents) {
      const prepared = prepareEvent(raw, validSkills, validCategories, now);
      const regKey = normalizedUrl(prepared.registration_url as string | null);
      if (!regKey || seenUrls.has(regKey)) {
        rejected += 1;
        continue;
      }
      seenUrls.add(regKey);
      const categorySlugs = (prepared._categories as string[]).filter((slug) => categories.has(slug));

      const sourceRow = await db
        .prepare("SELECT event_id FROM event_sources WHERE source_name = ? AND source_event_id = ?")
        .bind(raw.source_name, raw.source_event_id)
        .first<{ event_id: string }>();
      if (sourceRow) {
        const existing = await db.prepare("SELECT * FROM events WHERE id = ? AND deleted_at IS NULL").bind(sourceRow.event_id).first<Record<string, unknown>>();
        if (!existing) continue;
        let changed = false;
        const assignments: string[] = [];
        const values: unknown[] = [];
        for (const field of UPDATABLE_FIELDS) {
          const oldVal = existing[field];
          const newVal = prepared[field];
          const oldNorm = oldVal === null || oldVal === undefined ? null : oldVal;
          const newNorm = newVal === null || newVal === undefined ? null : newVal;
          const equal = field === "registration_fee" || field === "prize_pool"
            ? (oldNorm === null && newNorm === null) || (oldNorm !== null && newNorm !== null && Number(oldNorm) === Number(newNorm))
            : String(oldNorm ?? "") === String(newNorm ?? "");
          if (equal) continue;
          assignments.push(`${field} = ?`);
          values.push(newNorm);
          statements.push(
            db
              .prepare("INSERT INTO event_change_logs (id, event_id, changed_field, old_value, new_value, changed_at) VALUES (?, ?, ?, ?, ?, ?)")
              .bind(newId(), sourceRow.event_id, field, oldNorm === null ? null : String(oldNorm).slice(0, 500), newNorm === null ? null : String(newNorm).slice(0, 500), nowStr),
          );
          changed = true;
        }
        if (assignments.length) {
          assignments.push("last_updated_at = ?");
          values.push(nowStr, sourceRow.event_id);
          statements.push(db.prepare(`UPDATE events SET ${assignments.join(", ")} WHERE id = ?`).bind(...values));
        }
        const currentCats = (
          await db
            .prepare("SELECT c.slug AS slug FROM event_categories ec JOIN event_category_defs c ON c.id = ec.category_id WHERE ec.event_id = ?")
            .bind(sourceRow.event_id)
            .all<{ slug: string }>()
        ).results.map((r) => r.slug);
        const sameCats = currentCats.length === categorySlugs.length && categorySlugs.every((slug) => currentCats.includes(slug));
        if (!sameCats) {
          statements.push(db.prepare("DELETE FROM event_categories WHERE event_id = ?").bind(sourceRow.event_id));
          for (const slug of categorySlugs) {
            statements.push(db.prepare("INSERT OR IGNORE INTO event_categories (event_id, category_id) VALUES (?, ?)").bind(sourceRow.event_id, categories.get(slug)));
          }
          changed = true;
        }
        statements.push(db.prepare("UPDATE event_sources SET last_seen_at = ? WHERE source_name = ? AND source_event_id = ?").bind(nowStr, raw.source_name, raw.source_event_id));
        if (changed) {
          updated += 1;
          stats.updated += 1;
        } else {
          unchanged += 1;
          stats.unchanged += 1;
        }
        await flush(db, statements);
        continue;
      }

      // Same registration URL already stored from another source: attach this source.
      const allEvents = await db.prepare("SELECT id, registration_url FROM events WHERE registration_url IS NOT NULL AND deleted_at IS NULL").all<{ id: string; registration_url: string }>();
      const existingMatch = allEvents.results.find((e) => normalizedUrl(e.registration_url) === regKey);
      if (existingMatch) {
        statements.push(
          db
            .prepare("INSERT INTO event_sources (id, event_id, source_name, source_event_id, source_url, source_type, raw_data, first_seen_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
            .bind(newId(), existingMatch.id, raw.source_name, raw.source_event_id, raw.source_url, raw.source_name === "mlh" ? "html" : "api", JSON.stringify(raw.raw || {}), nowStr, nowStr),
        );
        await flush(db, statements);
        unchanged += 1;
        stats.unchanged += 1;
        continue;
      }

      // New event: unique slug.
      const baseSlug = slugify(String(prepared.title), 80);
      const slugTaken = async (candidate: string) => (await db.prepare("SELECT id FROM events WHERE slug = ?").bind(candidate).first()) !== null;
      let slug = `${baseSlug.slice(0, 280)}-${raw.source_name}`;
      if (await slugTaken(slug)) slug = `${baseSlug.slice(0, 260)}-${raw.source_name}-${Math.floor(Math.random() * 100000)}`;
      const eventId = newId();
      statements.push(
        db
          .prepare(
            `INSERT INTO events (id, slug, discovered_at, last_updated_at, verification_status, ${EVENT_COLUMNS.join(", ")}) VALUES (?, ?, ?, ?, 'unverified', ${EVENT_COLUMNS.map(() => "?").join(", ")})`,
          )
          .bind(eventId, slug, nowStr, nowStr, ...eventValues(prepared)),
      );
      for (const categorySlug of categorySlugs) {
        statements.push(db.prepare("INSERT OR IGNORE INTO event_categories (event_id, category_id) VALUES (?, ?)").bind(eventId, categories.get(categorySlug)));
      }
      statements.push(
        db
          .prepare("INSERT INTO event_sources (id, event_id, source_name, source_event_id, source_url, source_type, raw_data, first_seen_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(newId(), eventId, raw.source_name, raw.source_event_id, raw.source_url, raw.source_name === "mlh" ? "html" : "api", JSON.stringify(raw.raw || {}), nowStr, nowStr),
      );
      await flush(db, statements);
      discovered += 1;
      stats.discovered += 1;
      if (remainingChecks > 0 && prepared.registration_url) {
        toCheck.push({ id: eventId, url: String(prepared.registration_url) });
        remainingChecks -= 1;
      }
    }

    await db
      .prepare("INSERT INTO source_scans (id, source_name, started_at, completed_at, status, events_discovered, events_updated, events_rejected) VALUES (?, ?, ?, ?, 'success', ?, ?, ?)")
      .bind(scanId, adapter.name, nowStr, nowIso(), discovered, updated, rejected)
      .run();
  }

  // Registration link checks (bounded) in small parallel groups.
  for (let i = 0; i < toCheck.length; i += 6) {
    const group = toCheck.slice(i, i + 6);
    const results = await Promise.all(group.map((entry) => checkLink(entry.url)));
    for (let j = 0; j < group.length; j += 1) {
      const entry = group[j];
      const check = results[j];
      if (check.ok) {
        stats.linkChecked += 1;
        statements.push(
          db.prepare("UPDATE events SET verification_status = 'official_link_checked', last_verified_at = ? WHERE id = ?").bind(nowStr, entry.id),
        );
      } else {
        stats.needsReview += 1;
        statements.push(db.prepare("UPDATE events SET verification_status = 'needs_review', last_verified_at = NULL WHERE id = ?").bind(entry.id));
      }
      statements.push(
        db
          .prepare("INSERT INTO event_verifications (id, event_id, verification_type, verification_status, evidence_url, evidence_summary, confidence_score, verified_at) VALUES (?, ?, 'registration_link_check', ?, ?, ?, ?, ?)")
          .bind(
            newId(),
            entry.id,
            check.ok ? "official_link_checked" : "needs_review",
            entry.url,
            (check.ok ? `Registration link responded with HTTP ${check.status}` : `Registration link check failed: ${check.error || "no response"}`).slice(0, 500),
            check.ok ? 1 : 0,
            nowStr,
          ),
      );
    }
    await flush(db, statements);
  }

  // Refresh registration status for all upcoming events.
  const events = await db.prepare("SELECT id, registration_status, registration_deadline, event_end, status FROM events WHERE deleted_at IS NULL").all<{
    id: string;
    registration_status: string;
    registration_deadline: string | null;
    event_end: string | null;
    status: string;
  }>();
  for (const event of events.results) {
    if (event.status === "archived") continue;
    const end = parseDate(event.event_end);
    const deadline = parseDate(event.registration_deadline);
    let next = event.registration_status;
    if (end && end.getTime() <= now.getTime()) next = "completed";
    else if (deadline && deadline.getTime() <= now.getTime()) next = "closed";
    else if (deadline && deadline.getTime() <= now.getTime() + 3 * 86400000 && ["open", "closing_soon", "not_open"].includes(event.registration_status)) next = "closing_soon";
    else if (deadline && deadline.getTime() > now.getTime() + 3 * 86400000 && ["open", "closing_soon"].includes(event.registration_status)) next = "open";
    if (next !== event.registration_status) {
      statements.push(db.prepare("UPDATE events SET registration_status = ? WHERE id = ?").bind(next, event.id));
    }
  }
  await flush(db, statements);
  return stats;
}

let refreshPromise: Promise<DiscoveryStats | null> | null = null;

/** Refresh live events when the database is empty or the last scan is older than the interval. */
export async function maybeRefresh(db: D1Database, opts: { maxAgeMinutes?: number; maxLinkChecks?: number } = {}): Promise<DiscoveryStats | null> {
  if (refreshPromise) return refreshPromise;
  const maxAgeMs = (opts.maxAgeMinutes ?? 60) * 60000;
  refreshPromise = (async () => {
    const count = await db.prepare("SELECT COUNT(*) AS n FROM events WHERE deleted_at IS NULL").first<{ n: number }>();
    const lastScan = await db.prepare("SELECT MAX(completed_at) AS last FROM source_scans WHERE status = 'success'").first<{ last: string | null }>();
    const last = parseDate(lastScan?.last ?? null);
    const stale = !last || Date.now() - last.getTime() > maxAgeMs;
    if ((count?.n ?? 0) > 0 && !stale) return null;
    if (!stale && (count?.n ?? 0) === 0) {
      // Taxonomy is there but no events yet: try an immediate refresh.
    }
    try {
      return await runDiscovery(db, { maxLinkChecks: opts.maxLinkChecks ?? 24 });
    } catch (error) {
      console.error("Discovery refresh failed", error);
      return null;
    }
  })().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}
