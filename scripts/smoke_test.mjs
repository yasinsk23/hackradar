// Live API smoke test. Usage: node scripts/smoke_test.mjs
// Requires the backend on http://127.0.0.1:8000 with seeded demo user (scripts/seed.py)
// and live events (scripts/discover.py).

const BASE = process.env.API_URL ?? "http://127.0.0.1:8000/api/v1";

function assert(condition, message) {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    process.exit(1);
  }
}

async function call(path, { method = "GET", token, body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

const login = await call("/auth/login", {
  method: "POST",
  body: { email: "student@hackradar.dev", password: "DemoPass123!" },
});
assert(login.status === 200, `demo login failed (${login.status}): ${JSON.stringify(login.data)}`);
const token = login.data.access_token;
console.log(`login ok: ${login.data.user.email}`);

const profile = await call("/users/profile", { token });
assert(profile.status === 200, "profile fetch failed");
console.log(
  `profile ok: completion=${profile.data.completion_percent}% skills=${profile.data.skills.length} interests=${profile.data.interest_names.length}`,
);

const rec = await call("/events/recommended?limit=8", { token });
assert(rec.status === 200, "recommended fetch failed");
const items = rec.data.items;
assert(items.length > 0, "recommended returned no items");
const scores = items.map((e) => e.match.score);
assert(
  scores.every((s, i) => s >= 0 && s <= 100 && (i === 0 || scores[i - 1] >= s)),
  "recommendation scores are not sorted 0..100",
);
assert(items.every((e) => e.match.explanations.length > 0), "missing explanations");
assert(items.every((e) => e.match.eligibility !== "not_eligible"), "not_eligible event in recommended");
console.log("top recommendations:");
for (const e of items.slice(0, 3)) {
  console.log(`  ${e.match.score}% [${e.match.recommendation_type}] ${e.title} - ${e.match.explanations[0]}`);
}

const detail = await call(`/events/${items[0].slug}`, { token });
assert(detail.status === 200, "detail fetch failed");
assert(detail.data.match && detail.data.sources.length >= 1, "detail missing match or sources");
console.log(`detail ok: ${detail.data.title} (sources=${detail.data.sources.length}, eligibility=${detail.data.match.eligibility})`);

const deadlines = await call("/events/deadlines", { token });
assert(deadlines.status === 200, "deadlines failed");
const bucketCounts = Object.fromEntries(Object.entries(deadlines.data).map(([k, v]) => [k, v.length]));
console.log(`deadlines ok: ${JSON.stringify(bucketCounts)}`);

const nearby = await call(`/events/nearby?lat=${profile.data.latitude}&lng=${profile.data.longitude}&radius_km=100`, { token });
assert(nearby.status === 200, "nearby failed");
assert(nearby.data.every((e) => e.format !== "online"), "online event returned by nearby");
console.log(`nearby ok: ${nearby.data.length} offline/hybrid events within 100 km`);

const sample = await call("/events?q=%28sample%29&page_size=20", { token });
assert(sample.status === 200 && sample.data.total === 0, "sample events should be removed from the database");
console.log("no sample events in database");

const searchTerm = items[0].title.split(" ")[0];
const search = await call(`/events?q=${encodeURIComponent(searchTerm)}&page_size=20`, { token });
assert(search.status === 200 && search.data.total > 0, "search failed");
console.log(`search ok: ${search.data.total} results for "${searchTerm}"`);

const save = await call(`/users/saved-events/${items[0].id}`, { method: "POST", token });
assert(save.status === 201, "save failed");
const saved = await call("/users/saved-events", { token });
assert(saved.data.some((e) => e.id === items[0].id), "saved event missing");
const unsave = await call(`/users/saved-events/${items[0].id}`, { method: "DELETE", token });
assert(unsave.status === 200, "unsave failed");
console.log("saved/unsave ok");

const click = await call(`/registrations/${items[0].id}/click`, { method: "POST", token, body: {} });
assert(click.status === 200, "registration click failed");
assert(click.data.destination_domain && click.data.note.includes("does not confirm"), "click tracking response unexpected");
console.log(`registration click ok: ${click.data.destination_domain} (${click.data.platform})`);

const feedback = await call("/recommendations/feedback", {
  method: "POST",
  token,
  body: { event_id: items[0].id, feedback_type: "interested" },
});
assert(feedback.status === 201, "feedback failed");
console.log("feedback ok");

console.log("SMOKE OK");
