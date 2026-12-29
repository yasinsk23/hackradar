// Smoke test for the Cloudflare (Workers + D1) API. Usage: node scripts/smoke_cloudflare.mjs http://localhost:3000
const base = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
const api = `${base}/api/v1`;
let failures = 0;

function check(name, ok, extra = "") {
  if (ok) console.log(`ok   ${name}`);
  else {
    failures += 1;
    console.log(`FAIL ${name} ${extra}`);
  }
}

async function req(path, opts = {}) {
  const res = await fetch(`${api}${path}`, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(opts.headers ?? {}) },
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

const meta = await req("/meta/taxonomy");
check("meta/taxonomy", meta.status === 200 && meta.data.skills.length > 10 && meta.data.categories.length >= 10);

console.log("events (first call may run live discovery)…");
const events = await req("/events?sort=newest&page_size=5");
check("events list", events.status === 200 && Array.isArray(events.data.items), JSON.stringify(events.data).slice(0, 200));
console.log(`     total=${events.data.total ?? 0}`);
const first = events.data.items?.[0];
check("event has fields", !!first?.slug && !!first?.title && !!first?.verification_status);
check("guest has no match", first?.match === null);

const detail = first ? await req(`/events/${first.slug}`) : { status: 0, data: null };
check("event detail", detail.status === 200 && Array.isArray(detail.data.sources) && detail.data.sources.length > 0, JSON.stringify(detail.data).slice(0, 200));

const deadlines = await req("/events/deadlines");
check("deadlines buckets", deadlines.status === 200 && Array.isArray(deadlines.data?.closing_today));

const login = await req("/auth/login", { method: "POST", body: JSON.stringify({ email: "student@hackradar.dev", password: "DemoPass123!" }) });
check("demo login", login.status === 200 && !!login.data.access_token, JSON.stringify(login.data).slice(0, 200));
const auth = { Authorization: `Bearer ${login.data?.access_token ?? ""}` };

const me = await req("/auth/me", { headers: auth });
check("auth/me", me.status === 200 && me.data.email === "student@hackradar.dev");

const profile = await req("/users/profile", { headers: auth });
check("profile", profile.status === 200 && profile.data.completion_percent === 100, JSON.stringify(profile.data).slice(0, 200));

const rec = await req("/events/recommended?limit=10", { headers: auth });
check("recommended", rec.status === 200 && rec.data.items.length > 0 && typeof rec.data.items[0].match?.score === "number");
check("recommended has explanations", (rec.data.items?.[0]?.match?.explanations?.length ?? 0) > 0);

const match = first ? await req(`/events/${first.id}/match`, { headers: auth }) : { status: 0 };
check("event match", match.status === 200 && typeof match.data?.score === "number");

const refreshed = await req(`/events/${first.id}`, { headers: auth });
check("detail with match", refreshed.status === 200 && typeof refreshed.data?.match?.score === "number");

const upcoming = await req("/events/upcoming?page_size=3");
check("upcoming", upcoming.status === 200 && upcoming.data.length > 0);

const cats = await req("/events/categories");
check("categories", cats.status === 200 && cats.data.length > 0);

const nearby = await req("/events/nearby?lat=17.385&lng=78.4867&radius_km=100");
check("nearby", nearby.status === 200 && Array.isArray(nearby.data));

if (first) {
  const save = await req(`/users/saved-events/${first.id}`, { method: "POST", headers: auth });
  check("save event", save.status === 201 && save.data.saved === true);
  const savedList = await req("/users/saved-events", { headers: auth });
  check("saved list", savedList.status === 200 && savedList.data.some((e) => e.id === first.id) && savedList.data[0].is_saved === true);
  const unsave = await req(`/users/saved-events/${first.id}`, { method: "DELETE", headers: auth });
  check("unsave event", unsave.status === 200 && unsave.data.saved === false);

  const click = await req(`/registrations/${first.id}/click`, { method: "POST", headers: auth, body: "{}" });
  check("registration click", click.status === 200 && click.data.registration_url === first.registration_url);

  const fb = await req("/recommendations/feedback", { method: "POST", headers: auth, body: JSON.stringify({ event_id: first.id, feedback_type: "interested" }) });
  check("feedback", fb.status === 201);
}

// Reminders: use an event that still has a deadline or start in the future.
const target = rec.data.items?.find((e) => e.registration_deadline || e.event_start) ?? first;
if (target) {
  const reminder = await req(`/notifications/reminders/${target.id}`, { method: "POST", headers: auth });
  check("create reminder", reminder.status === 201 && !!reminder.data.remind_at, JSON.stringify(reminder.data).slice(0, 200));
  const reminders = await req("/notifications/reminders", { headers: auth });
  check("list reminders", reminders.status === 200 && reminders.data.some((r) => r.event_id === target.id));
  const del = await req(`/notifications/reminders/${target.id}`, { method: "DELETE", headers: auth });
  check("delete reminder", del.status === 200 && del.data.reminding === false);
}

const notes = await req("/notifications", { headers: auth });
check("notifications", notes.status === 200 && Array.isArray(notes.data));

// New user: register, empty profile, optional detail saves.
const email = `smoke-${Date.now()}@example.com`;
const reg = await req("/auth/register", { method: "POST", body: JSON.stringify({ email, full_name: "Smoke Tester", password: "Password123!" }) });
check("register", reg.status === 201 && !!reg.data.access_token, JSON.stringify(reg.data).slice(0, 200));
const auth2 = { Authorization: `Bearer ${reg.data?.access_token ?? ""}` };
const p2 = await req("/users/profile", { headers: auth2 });
check("new profile optional", p2.status === 200 && p2.data.completion_percent === 0 && p2.data.skills.length === 0);
const taxonomy = meta.data;
const upd = await req("/users/profile", { method: "PUT", headers: auth2, body: JSON.stringify({ college_name: "Smoke College", degree: "B.Tech", city: "Hyderabad" }) });
check("update profile", upd.status === 200 && upd.data.college_name === "Smoke College" && upd.data.completion_percent > 0);
const skillPut = await req("/users/skills", {
  method: "PUT",
  headers: auth2,
  body: JSON.stringify({ skills: [{ skill_id: taxonomy.skills[0].id, proficiency: 3 }] }),
});
check("update skills", skillPut.status === 200 && skillPut.data.length === 1);
const intPut = await req("/users/interests", {
  method: "PUT",
  headers: auth2,
  body: JSON.stringify({ interest_ids: [taxonomy.interests[0].id], custom_interests: ["Space Tech"] }),
});
check("update interests", intPut.status === 200 && intPut.data.custom_interests[0] === "Space Tech");
const goalPut = await req("/users/learning-goals", { method: "PUT", headers: auth2, body: JSON.stringify({ goal_ids: [taxonomy.learning_goals[0].id] }) });
check("update goals", goalPut.status === 200 && goalPut.data.length === 1);
const prefPut = await req("/users/recommendation-preferences", {
  method: "PUT",
  headers: auth2,
  body: JSON.stringify({ preferred_formats: ["online"], preferred_categories: [], preferred_levels: ["beginner"], free_only: false, preferred_team_mode: "any", preferred_max_duration_days: null }),
});
check("update preferences", prefPut.status === 200 && prefPut.data.preferred_formats[0] === "online");

const unauth = await req("/users/profile");
check("auth required", unauth.status === 401);

console.log(failures === 0 ? "SMOKE OK" : `SMOKE FAILED (${failures})`);
process.exit(failures === 0 ? 0 : 1);
