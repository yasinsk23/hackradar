"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Download, Plus, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { CardsSkeleton, ErrorState } from "@/components/empty-state";
import { ChipPicker } from "@/components/category-chips";
import { LiquidTabs } from "@/components/liquid-tabs";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Profile } from "@/lib/types";
import { cn } from "@/lib/utils";

const PROFICIENCY = [
  { value: 1, label: "Exploring" },
  { value: 2, label: "Beginner" },
  { value: 3, label: "Intermediate" },
  { value: 4, label: "Advanced" },
  { value: 5, label: "Expert" },
];

const RADII = [10, 25, 50, 100, 250, 500];

function SaveRow({ message, busy, onSave, label = "Save changes" }: { message: string | null; busy: boolean; onSave: () => void; label?: string }) {
  return (
    <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
      <button type="button" className="btn btn-primary btn-sm" onClick={onSave} disabled={busy}>
        {busy ? "Saving…" : label}
      </button>
      {message && (
        <span className="text-xs text-secondary" role="status">
          {message}
        </span>
      )}
    </div>
  );
}

function AcademicSection({ profile }: { profile: Profile }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    college_name: profile.college_name ?? "",
    degree: profile.degree ?? "",
    department: profile.department ?? "",
    academic_year: profile.academic_year ? String(profile.academic_year) : "",
    graduation_year: profile.graduation_year ? String(profile.graduation_year) : "",
    city: profile.city ?? "",
    state: profile.state ?? "",
    country: profile.country ?? "",
    github_url: profile.github_url ?? "",
    portfolio_url: profile.portfolio_url ?? "",
    previous_hackathons: String(profile.previous_hackathons),
    completed_projects: String(profile.completed_projects),
    latitude: profile.latitude !== null ? String(profile.latitude) : "",
    longitude: profile.longitude !== null ? String(profile.longitude) : "",
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  function set(key: keyof typeof form, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function useMyLocation() {
    setMessage(null);
    if (!("geolocation" in navigator)) {
      setMessage("Location is not available in this browser.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((f) => ({
          ...f,
          latitude: pos.coords.latitude.toFixed(5),
          longitude: pos.coords.longitude.toFixed(5),
        }));
        setLocating(false);
        setMessage("Location filled. Save changes to use it for nearby events.");
      },
      () => {
        setLocating(false);
        setMessage("Could not get your location. You can enter coordinates manually.");
      },
      { timeout: 10000 },
    );
  }

  async function save() {
    setBusy(true);
    setMessage(null);
    const num = (v: string) => (v.trim() === "" ? null : Number(v));
    try {
      await api.users.updateProfile({
        college_name: form.college_name.trim() || null,
        degree: form.degree.trim() || null,
        department: form.department.trim() || null,
        academic_year: num(form.academic_year),
        graduation_year: num(form.graduation_year),
        city: form.city.trim() || null,
        state: form.state.trim() || null,
        country: form.country.trim() || null,
        github_url: form.github_url.trim() || null,
        portfolio_url: form.portfolio_url.trim() || null,
        previous_hackathons: Math.max(0, Number(form.previous_hackathons) || 0),
        completed_projects: Math.max(0, Number(form.completed_projects) || 0),
        latitude: num(form.latitude),
        longitude: num(form.longitude),
        preferred_radius_km: profile.preferred_radius_km,
      });
      setMessage("Profile saved.");
      await queryClient.invalidateQueries({ queryKey: ["profile"] });
      await queryClient.invalidateQueries({ queryKey: ["recommended"] });
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Could not save profile.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card p-5 sm:p-6" aria-label="Academic profile">
      <h2 className="section-title">Academic profile and location</h2>
      <p className="mt-1 text-xs text-muted">All fields are optional. Location is only requested when you click the button below.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="p_college" className="label">College or university</label>
          <input id="p_college" className="input" value={form.college_name} onChange={(e) => set("college_name", e.target.value)} />
        </div>
        <div>
          <label htmlFor="p_degree" className="label">Degree</label>
          <input id="p_degree" className="input" value={form.degree} onChange={(e) => set("degree", e.target.value)} placeholder="B.Tech, BCA, MCA…" />
        </div>
        <div>
          <label htmlFor="p_department" className="label">Department</label>
          <input id="p_department" className="input" value={form.department} onChange={(e) => set("department", e.target.value)} />
        </div>
        <div>
          <label htmlFor="p_year" className="label">Current year</label>
          <select id="p_year" className="input" value={form.academic_year} onChange={(e) => set("academic_year", e.target.value)}>
            <option value="">Not set</option>
            {[1, 2, 3, 4, 5, 6].map((y) => (
              <option key={y} value={y}>Year {y}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="p_grad" className="label">Graduation year</label>
          <input id="p_grad" type="number" min={2000} max={2100} className="input" value={form.graduation_year} onChange={(e) => set("graduation_year", e.target.value)} />
        </div>
        <div>
          <label htmlFor="p_city" className="label">City</label>
          <input id="p_city" className="input" value={form.city} onChange={(e) => set("city", e.target.value)} />
        </div>
        <div>
          <label htmlFor="p_state" className="label">State</label>
          <input id="p_state" className="input" value={form.state} onChange={(e) => set("state", e.target.value)} />
        </div>
        <div>
          <label htmlFor="p_country" className="label">Country</label>
          <input id="p_country" className="input" value={form.country} onChange={(e) => set("country", e.target.value)} />
        </div>
        <div>
          <label htmlFor="p_radius" className="label">Travel radius: {profile.preferred_radius_km} km</label>
          <p className="text-xs text-muted">Change this in recommendation preferences below.</p>
        </div>
        <div>
          <label htmlFor="p_github" className="label">GitHub profile (optional)</label>
          <input id="p_github" className="input" value={form.github_url} onChange={(e) => set("github_url", e.target.value)} placeholder="https://github.com/…" />
        </div>
        <div>
          <label htmlFor="p_portfolio" className="label">Portfolio website (optional)</label>
          <input id="p_portfolio" className="input" value={form.portfolio_url} onChange={(e) => set("portfolio_url", e.target.value)} placeholder="https://…" />
        </div>
        <div>
          <label htmlFor="p_hacks" className="label">Previous hackathons</label>
          <input id="p_hacks" type="number" min={0} className="input" value={form.previous_hackathons} onChange={(e) => set("previous_hackathons", e.target.value)} />
        </div>
        <div>
          <label htmlFor="p_projects" className="label">Completed projects</label>
          <input id="p_projects" type="number" min={0} className="input" value={form.completed_projects} onChange={(e) => set("completed_projects", e.target.value)} />
        </div>
        <div>
          <label htmlFor="p_lat" className="label">Latitude</label>
          <input id="p_lat" className="input font-mono" value={form.latitude} onChange={(e) => set("latitude", e.target.value)} placeholder="e.g. 17.38500" />
        </div>
        <div>
          <label htmlFor="p_lng" className="label">Longitude</label>
          <input id="p_lng" className="input font-mono" value={form.longitude} onChange={(e) => set("longitude", e.target.value)} placeholder="e.g. 78.48670" />
        </div>
        <div className="sm:col-span-2">
          <button type="button" className="btn btn-secondary btn-sm" onClick={useMyLocation} disabled={locating}>
            {locating ? "Getting location…" : "Use my current location"}
          </button>
          <span className="ml-2 text-xs text-muted">Used only to find nearby offline events.</span>
        </div>
      </div>
      <SaveRow message={message} busy={busy} onSave={save} />
    </section>
  );
}

function SkillsSection({ profile }: { profile: Profile }) {
  const queryClient = useQueryClient();
  const taxonomy = useQuery({ queryKey: ["taxonomy"], queryFn: api.meta.taxonomy });
  const [skills, setSkills] = useState(profile.skills.map((s) => ({ skill_id: s.skill_id, name: s.skill_name, proficiency: s.proficiency })));
  const [draftId, setDraftId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const options = (taxonomy.data?.skills ?? []).filter((s) => !skills.some((x) => x.skill_id === s.id));

  function add() {
    const skill = taxonomy.data?.skills.find((s) => s.id === draftId);
    if (!skill) return;
    setSkills((prev) => [...prev, { skill_id: skill.id, name: skill.name, proficiency: 2 }]);
    setDraftId("");
  }

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      await api.users.updateSkills(skills.map((s) => ({ skill_id: s.skill_id, proficiency: s.proficiency })));
      setMessage("Skills saved. Recommendations will refresh.");
      await queryClient.invalidateQueries({ queryKey: ["profile"] });
      await queryClient.invalidateQueries({ queryKey: ["recommended"] });
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Could not save skills.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card p-5 sm:p-6" aria-label="Skills">
      <h2 className="section-title">Technical skills</h2>
      <p className="mt-1 text-xs text-muted">Levels are self-rated. They are never shown as verified experience.</p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <label htmlFor="skill_add" className="sr-only">Add a skill</label>
        <select id="skill_add" className="input" value={draftId} onChange={(e) => setDraftId(e.target.value)}>
          <option value="">Select a skill to add</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>{option.name} ({option.category})</option>
          ))}
        </select>
        <button type="button" className="btn btn-secondary shrink-0" onClick={add} disabled={!draftId}>
          <Plus className="h-4 w-4" aria-hidden />
          Add skill
        </button>
      </div>
      {skills.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-border px-4 py-5 text-center text-sm text-muted">No skills added yet.</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {skills.map((skill) => (
            <li key={skill.skill_id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface-2/50 px-3 py-2.5">
              <span className="min-w-[140px] flex-1 text-sm font-medium">{skill.name}</span>
              <label className="sr-only" htmlFor={`psk-${skill.skill_id}`}>Proficiency for {skill.name}</label>
              <select
                id={`psk-${skill.skill_id}`}
                className="input !w-auto !py-1.5"
                value={skill.proficiency}
                onChange={(e) => setSkills((prev) => prev.map((s) => (s.skill_id === skill.skill_id ? { ...s, proficiency: Number(e.target.value) } : s)))}
              >
                {PROFICIENCY.map((p) => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
              </select>
              <button type="button" className="btn btn-ghost btn-sm !px-2" aria-label={`Remove ${skill.name}`} onClick={() => setSkills((prev) => prev.filter((s) => s.skill_id !== skill.skill_id))}>
                <X className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <SaveRow message={message} busy={busy} onSave={save} />
    </section>
  );
}

function InterestsSection({ profile }: { profile: Profile }) {
  const queryClient = useQueryClient();
  const taxonomy = useQuery({ queryKey: ["taxonomy"], queryFn: api.meta.taxonomy });
  const [selected, setSelected] = useState<Set<string>>(new Set(profile.interest_ids));
  const [custom, setCustom] = useState<string[]>(profile.custom_interests);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function addCustom() {
    const value = draft.trim();
    if (!value) return;
    if (!custom.some((c) => c.toLowerCase() === value.toLowerCase())) setCustom((prev) => [...prev, value]);
    setDraft("");
  }

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      await api.users.updateInterests({ interest_ids: Array.from(selected), custom_interests: custom });
      setMessage("Interests saved. Recommendations will refresh.");
      await queryClient.invalidateQueries({ queryKey: ["profile"] });
      await queryClient.invalidateQueries({ queryKey: ["recommended"] });
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Could not save interests.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card p-5 sm:p-6" aria-label="Interests">
      <h2 className="section-title">Technical interests</h2>
      <p className="mt-1 text-xs text-muted">Pick the areas you want to see opportunities in.</p>
      <div className="mt-4">
        {taxonomy.isLoading ? (
          <p className="text-sm text-muted">Loading interests…</p>
        ) : (
          <ChipPicker options={taxonomy.data?.interests ?? []} selected={selected} onToggle={toggle} grouped />
        )}
      </div>
      <div className="mt-4">
        <label htmlFor="custom_interest" className="label">Custom interest</label>
        <div className="flex gap-2">
          <input
            id="custom_interest"
            className="input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addCustom();
              }
            }}
            placeholder="e.g. Space Tech"
          />
          <button type="button" className="btn btn-secondary shrink-0" onClick={addCustom}>
            <Plus className="h-4 w-4" aria-hidden />
            Add
          </button>
        </div>
        {custom.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {custom.map((item) => (
              <span key={item} className="chip chip-active">
                {item}
                <button type="button" aria-label={`Remove ${item}`} onClick={() => setCustom((prev) => prev.filter((c) => c !== item))}>
                  <X className="h-3 w-3" aria-hidden />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
      <SaveRow message={message} busy={busy} onSave={save} />
    </section>
  );
}

function GoalsSection({ profile }: { profile: Profile }) {
  const queryClient = useQueryClient();
  const taxonomy = useQuery({ queryKey: ["taxonomy"], queryFn: api.meta.taxonomy });
  const [selected, setSelected] = useState<Set<string>>(new Set(profile.goal_ids));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      await api.users.updateGoals(Array.from(selected));
      setMessage("Learning goals saved.");
      await queryClient.invalidateQueries({ queryKey: ["profile"] });
      await queryClient.invalidateQueries({ queryKey: ["recommended"] });
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Could not save goals.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card p-5 sm:p-6" aria-label="Learning goals">
      <h2 className="section-title">Learning goals</h2>
      <p className="mt-1 text-xs text-muted">What do you want to get out of these opportunities?</p>
      <div className="mt-4">
        {taxonomy.isLoading ? (
          <p className="text-sm text-muted">Loading goals…</p>
        ) : (
          <ChipPicker options={taxonomy.data?.learning_goals ?? []} selected={selected} onToggle={toggle} />
        )}
      </div>
      <SaveRow message={message} busy={busy} onSave={save} />
    </section>
  );
}

function PreferencesSection({ profile }: { profile: Profile }) {
  const queryClient = useQueryClient();
  const taxonomy = useQuery({ queryKey: ["taxonomy"], queryFn: api.meta.taxonomy });
  const prefs = profile.preferences;
  const [formats, setFormats] = useState<Set<string>>(new Set(prefs.preferred_formats));
  const [levels, setLevels] = useState<Set<string>>(new Set(prefs.preferred_levels));
  const [categories, setCategories] = useState<Set<string>>(new Set(prefs.preferred_categories));
  const [freeOnly, setFreeOnly] = useState(prefs.free_only);
  const [teamMode, setTeamMode] = useState(prefs.preferred_team_mode);
  const [maxDays, setMaxDays] = useState(prefs.preferred_max_duration_days ? String(prefs.preferred_max_duration_days) : "");
  const [radius, setRadius] = useState(profile.preferred_radius_km);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  function toggleFrom(setter: React.Dispatch<React.SetStateAction<Set<string>>>, value: string) {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  }

  async function save(reset = false) {
    setBusy(true);
    setMessage(null);
    const payload = reset
      ? {
          preferred_formats: ["online", "offline", "hybrid"],
          preferred_categories: [],
          preferred_levels: ["beginner", "intermediate", "advanced"],
          free_only: false,
          preferred_team_mode: "any",
          preferred_max_duration_days: null,
        }
      : {
          preferred_formats: Array.from(formats),
          preferred_categories: Array.from(categories),
          preferred_levels: Array.from(levels),
          free_only: freeOnly,
          preferred_team_mode: teamMode,
          preferred_max_duration_days: maxDays.trim() === "" ? null : Number(maxDays),
        };
    try {
      await api.users.updatePreferences(payload);
      await api.users.updateProfile(reset ? { preferred_radius_km: 50 } : { preferred_radius_km: radius });
      if (reset) {
        setFormats(new Set(payload.preferred_formats));
        setLevels(new Set(payload.preferred_levels));
        setCategories(new Set());
        setFreeOnly(false);
        setTeamMode("any");
        setMaxDays("");
        setRadius(50);
      }
      setMessage(reset ? "Preferences reset to defaults." : "Preferences saved. Recommendations will refresh.");
      await queryClient.invalidateQueries({ queryKey: ["profile"] });
      await queryClient.invalidateQueries({ queryKey: ["recommended"] });
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Could not save preferences.");
    } finally {
      setBusy(false);
    }
  }

  const chips = (options: Array<{ value: string; label: string }>, selected: Set<string>, setter: React.Dispatch<React.SetStateAction<Set<string>>>) => (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => {
        const active = selected.has(option.value);
        return (
          <button key={option.value} type="button" aria-pressed={active} className={cn("chip", active && "chip-active")} onClick={() => toggleFrom(setter, option.value)}>
            {active && <Check className="h-3 w-3" aria-hidden />}
            {option.label}
          </button>
        );
      })}
    </div>
  );

  return (
    <section className="card p-5 sm:p-6" aria-label="Recommendation preferences">
      <h2 className="section-title">Recommendation preferences</h2>
      <p className="mt-1 text-xs text-muted">Control which events are suggested and how your feed is ranked.</p>
      <div className="mt-4 space-y-5">
        <div>
          <p className="label">Event formats</p>
          {chips([{ value: "online", label: "Online" }, { value: "offline", label: "Offline" }, { value: "hybrid", label: "Hybrid" }], formats, setFormats)}
        </div>
        <div>
          <p className="label">Preferred levels</p>
          {chips([{ value: "beginner", label: "Beginner friendly" }, { value: "intermediate", label: "Intermediate" }, { value: "advanced", label: "Advanced" }], levels, setLevels)}
        </div>
        <div>
          <p className="label">Preferred categories</p>
          {taxonomy.isLoading ? (
            <p className="text-sm text-muted">Loading categories…</p>
          ) : (
            chips((taxonomy.data?.categories ?? []).map((c) => ({ value: c.slug, label: c.name })), categories, setCategories)
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="label">Team preference</p>
            <LiquidTabs
              ariaLabel="Team preference"
              items={[
                { value: "any", label: "Any" },
                { value: "individual", label: "Individual" },
                { value: "team", label: "Team" },
              ]}
              value={teamMode}
              onChange={setTeamMode}
              className="glass inline-flex items-center gap-1 rounded-full p-1"
            />
          </div>
          <div>
            <p className="label">Fee preference</p>
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" checked={freeOnly} onChange={(e) => setFreeOnly(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--primary))]" />
              Free events only
            </label>
          </div>
          <div>
            <label htmlFor="pref_days" className="label">Maximum event duration (days)</label>
            <input id="pref_days" type="number" min={1} max={365} className="input" value={maxDays} onChange={(e) => setMaxDays(e.target.value)} placeholder="Any duration" />
          </div>
          <div>
            <label htmlFor="pref_radius" className="label">Travel radius: {radius} km</label>
            <input
              id="pref_radius"
              type="range"
              min={10}
              max={500}
              step={10}
              value={radius}
              onChange={(e) => setRadius(Number(e.target.value))}
              className="w-full accent-[rgb(var(--primary))]"
            />
            <div className="mt-1 flex flex-wrap gap-1.5">
              {RADII.map((r) => (
                <button key={r} type="button" className={cn("chip !py-1", radius === r && "chip-active")} onClick={() => setRadius(r)}>
                  {r} km
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => void save(false)} disabled={busy}>
          {busy ? "Saving…" : "Save preferences"}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void save(true)} disabled={busy}>
          Reset to defaults
        </button>
        {message && <span className="text-xs text-secondary" role="status">{message}</span>}
      </div>
    </section>
  );
}

export default function ProfilePage() {
  const { user, loading } = useAuth();
  const profile = useQuery({ queryKey: ["profile"], queryFn: api.users.profile, enabled: !!user });

  function exportProfile() {
    if (!profile.data) return;
    const blob = new Blob([JSON.stringify(profile.data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "hackradar-profile.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading) return <CardsSkeleton count={2} />;
  if (!user) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-secondary">Profile</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight sm:text-3xl">Your student profile</h1>
        </div>
        <div className="card p-6">
          <h2 className="section-title">Profile details are optional</h2>
          <p className="mt-2 text-sm text-muted">
            You can browse HackRadar without an account. Log in when you want to save your details, get personal
            matches, or turn on hackathon reminders. You can skip any question.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/login" className="btn btn-primary btn-sm">
              Log in
            </Link>
            <Link href="/discover" className="btn btn-secondary btn-sm">
              Keep browsing
            </Link>
          </div>
        </div>
      </div>
    );
  }
  if (profile.isLoading) return <CardsSkeleton count={2} />;
  if (profile.error) {
    return (
      <ErrorState
        message={profile.error instanceof ApiError ? profile.error.message : "Could not load your profile."}
        onRetry={() => void profile.refetch()}
      />
    );
  }
  const data = profile.data;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-secondary">Profile</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight sm:text-3xl">{data.full_name}</h1>
          <p className="mt-1 text-sm text-muted">
            {user?.email ?? data.email} · Profile {data.completion_percent}% complete
          </p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={exportProfile}>
          <Download className="h-4 w-4" aria-hidden />
          Export profile (JSON)
        </button>
      </div>

      <div className="card p-4">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium">Optional details completed</span>
          <span className="font-mono text-muted">{data.completion_percent}%</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2/60" role="progressbar" aria-valuenow={data.completion_percent} aria-valuemin={0} aria-valuemax={100} aria-label="Profile completion">
          <div className="h-full rounded-full bg-gradient-to-r from-primary to-secondary" style={{ width: `${data.completion_percent}%` }} />
        </div>
      </div>

      <AcademicSection profile={data} />
      <SkillsSection profile={data} />
      <InterestsSection profile={data} />
      <GoalsSection profile={data} />
      <PreferencesSection profile={data} />

      <p className="text-xs text-muted">
        Your profile is private by default and is used only to match and rank opportunities. To delete your account, contact the HackRadar team.
      </p>
    </div>
  );
}
