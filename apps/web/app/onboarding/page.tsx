"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { ChipPicker } from "@/components/category-chips";
import { ThemeToggle } from "@/components/theme-toggle";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

const PROFICIENCY = [
  { value: 1, label: "Exploring" },
  { value: 2, label: "Beginner" },
  { value: 3, label: "Intermediate" },
  { value: 4, label: "Advanced" },
  { value: 5, label: "Expert" },
];

const STEPS = ["Academic profile", "Interests", "Skills", "Goals & preferences"];
const RADIUS_OPTIONS = [10, 25, 50, 100, 250, 500];

interface SkillDraft {
  skill_id: string;
  name: string;
  proficiency: number;
}

export default function OnboardingPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, loading } = useAuth();

  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Step 1
  const [academic, setAcademic] = useState({
    college_name: "",
    degree: "",
    department: "",
    academic_year: "",
    graduation_year: "",
    city: "",
    state: "",
    country: "India",
    preferred_radius_km: 50,
  });

  // Step 2
  const [interestIds, setInterestIds] = useState<Set<string>>(new Set());
  const [customInterests, setCustomInterests] = useState<string[]>([]);
  const [customDraft, setCustomDraft] = useState("");

  // Step 3
  const [skills, setSkills] = useState<SkillDraft[]>([]);
  const [skillDraftId, setSkillDraftId] = useState("");

  // Step 4
  const [goalIds, setGoalIds] = useState<Set<string>>(new Set());
  const [formats, setFormats] = useState<Set<string>>(new Set(["online", "offline", "hybrid"]));
  const [freeOnly, setFreeOnly] = useState(false);
  const [teamMode, setTeamMode] = useState("any");

  const taxonomy = useQuery({ queryKey: ["taxonomy"], queryFn: api.meta.taxonomy });
  const profile = useQuery({ queryKey: ["profile"], queryFn: api.users.profile, enabled: !!user });

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  const interests = useMemo(() => taxonomy.data?.interests ?? [], [taxonomy.data]);
  const skillOptions = useMemo(() => taxonomy.data?.skills ?? [], [taxonomy.data]);
  const goals = useMemo(() => taxonomy.data?.learning_goals ?? [], [taxonomy.data]);
  const categories = taxonomy.data?.categories ?? [];

  function toggle(setter: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function addCustomInterest() {
    const value = customDraft.trim();
    if (!value) return;
    if (!customInterests.some((i) => i.toLowerCase() === value.toLowerCase())) {
      setCustomInterests((prev) => [...prev, value]);
    }
    setCustomDraft("");
  }

  function addSkill() {
    const skill = skillOptions.find((s) => s.id === skillDraftId);
    if (!skill || skills.some((s) => s.skill_id === skill.id)) return;
    setSkills((prev) => [...prev, { skill_id: skill.id, name: skill.name, proficiency: 2 }]);
    setSkillDraftId("");
  }

  async function saveStep1() {
    const payload: Record<string, unknown> = {
      college_name: academic.college_name.trim() || null,
      degree: academic.degree.trim() || null,
      department: academic.department.trim() || null,
      academic_year: academic.academic_year ? Number(academic.academic_year) : null,
      graduation_year: academic.graduation_year ? Number(academic.graduation_year) : null,
      city: academic.city.trim() || null,
      state: academic.state.trim() || null,
      country: academic.country.trim() || null,
      preferred_radius_km: Number(academic.preferred_radius_km),
    };
    await api.users.updateProfile(payload);
  }

  async function saveStep2() {
    await api.users.updateInterests({ interest_ids: Array.from(interestIds), custom_interests: customInterests });
  }

  async function saveStep3() {
    await api.users.updateSkills(skills.map((s) => ({ skill_id: s.skill_id, proficiency: s.proficiency })));
  }

  async function saveStep4() {
    await api.users.updateGoals(Array.from(goalIds));
    await api.users.updatePreferences({
      preferred_formats: Array.from(formats),
      preferred_categories: profile.data?.preferences.preferred_categories ?? [],
      preferred_levels: ["beginner", "intermediate", "advanced"],
      free_only: freeOnly,
      preferred_team_mode: teamMode,
      preferred_max_duration_days: profile.data?.preferences.preferred_max_duration_days ?? null,
    });
  }

  async function goNext(skip = false) {
    setError(null);
    setSaving(true);
    try {
      if (!skip) {
        if (step === 0) await saveStep1();
        if (step === 1) await saveStep2();
        if (step === 2) await saveStep3();
        if (step === 3) {
          await saveStep4();
          await queryClient.invalidateQueries();
          router.push("/discover");
          return;
        }
      }
      setStep((s) => Math.min(s + 1, STEPS.length - 1));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  function goBack() {
    setError(null);
    setStep((s) => Math.max(s - 1, 0));
  }

  if (loading || !user) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-muted">Loading…</div>;
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-border">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:px-6">
          <span className="font-display text-lg font-semibold tracking-tight">HackRadar</span>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => router.push("/discover")}
              disabled={saving}
            >
              Skip for now
            </button>
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <div className="mb-6">
          <p className="font-mono text-xs uppercase tracking-widest text-secondary">
            Step {step + 1} of {STEPS.length}
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight sm:text-3xl">{STEPS[step]}</h1>
          <div className="mt-4 flex gap-1.5" aria-hidden>
            {STEPS.map((label, index) => (
              <span
                key={label}
                className={cn("h-1.5 flex-1 rounded-full", index <= step ? "bg-primary" : "bg-surface-2")}
              />
            ))}
          </div>
          <p className="mt-3 text-sm text-muted">
            {step === 0 && "Tell us about your studies. Every field is optional - you can add it later."}
            {step === 1 && "Pick the technologies and topics you are curious about."}
            {step === 2 && "Add skills you have and rate your own level. Self-rated skills are never marked as verified."}
            {step === 3 && "Choose what you want to achieve and how you like to participate."}
          </p>
        </div>

        <div className="card p-5 sm:p-6">
          {step === 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="college_name" className="label">
                  College or university
                </label>
                <input
                  id="college_name"
                  className="input"
                  value={academic.college_name}
                  onChange={(e) => setAcademic({ ...academic, college_name: e.target.value })}
                  placeholder="e.g. Demo Institute of Technology"
                />
              </div>
              <div>
                <label htmlFor="degree" className="label">
                  Degree
                </label>
                <input
                  id="degree"
                  className="input"
                  value={academic.degree}
                  onChange={(e) => setAcademic({ ...academic, degree: e.target.value })}
                  placeholder="B.Tech, BCA, MCA, B.Sc…"
                />
              </div>
              <div>
                <label htmlFor="department" className="label">
                  Department
                </label>
                <input
                  id="department"
                  className="input"
                  value={academic.department}
                  onChange={(e) => setAcademic({ ...academic, department: e.target.value })}
                  placeholder="Computer Science"
                />
              </div>
              <div>
                <label htmlFor="academic_year" className="label">
                  Current year
                </label>
                <select
                  id="academic_year"
                  className="input"
                  value={academic.academic_year}
                  onChange={(e) => setAcademic({ ...academic, academic_year: e.target.value })}
                >
                  <option value="">Select year</option>
                  {[1, 2, 3, 4, 5, 6].map((y) => (
                    <option key={y} value={y}>
                      Year {y}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="graduation_year" className="label">
                  Graduation year
                </label>
                <input
                  id="graduation_year"
                  type="number"
                  min={2000}
                  max={2100}
                  className="input"
                  value={academic.graduation_year}
                  onChange={(e) => setAcademic({ ...academic, graduation_year: e.target.value })}
                  placeholder="e.g. 2028"
                />
              </div>
              <div>
                <label htmlFor="city" className="label">
                  City
                </label>
                <input
                  id="city"
                  className="input"
                  value={academic.city}
                  onChange={(e) => setAcademic({ ...academic, city: e.target.value })}
                  placeholder="e.g. Hyderabad"
                />
              </div>
              <div>
                <label htmlFor="state" className="label">
                  State
                </label>
                <input
                  id="state"
                  className="input"
                  value={academic.state}
                  onChange={(e) => setAcademic({ ...academic, state: e.target.value })}
                  placeholder="e.g. Telangana"
                />
              </div>
              <div>
                <label htmlFor="country" className="label">
                  Country
                </label>
                <input
                  id="country"
                  className="input"
                  value={academic.country}
                  onChange={(e) => setAcademic({ ...academic, country: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="radius" className="label">
                  Travel radius for offline events: {academic.preferred_radius_km} km
                </label>
                <input
                  id="radius"
                  type="range"
                  min={10}
                  max={500}
                  step={10}
                  value={academic.preferred_radius_km}
                  onChange={(e) => setAcademic({ ...academic, preferred_radius_km: Number(e.target.value) })}
                  className="w-full accent-[rgb(var(--primary))]"
                />
                <div className="mt-1 flex justify-between font-mono text-[10px] text-muted">
                  <span>10 km</span>
                  <span>500 km</span>
                </div>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <ChipPicker
                options={interests}
                selected={interestIds}
                onToggle={(id) => toggle(setInterestIds, id)}
                grouped
                emptyLabel={taxonomy.isLoading ? "Loading interests…" : "No interests available."}
              />
              <div>
                <label htmlFor="custom_interest" className="label">
                  Custom interest
                </label>
                <div className="flex gap-2">
                  <input
                    id="custom_interest"
                    className="input"
                    value={customDraft}
                    onChange={(e) => setCustomDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addCustomInterest();
                      }
                    }}
                    placeholder="e.g. Space Tech, Quantum Computing"
                  />
                  <button type="button" className="btn btn-secondary shrink-0" onClick={addCustomInterest}>
                    <Plus className="h-4 w-4" aria-hidden />
                    Add
                  </button>
                </div>
                {customInterests.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {customInterests.map((item) => (
                      <span key={item} className="chip chip-active">
                        {item}
                        <button
                          type="button"
                          aria-label={`Remove ${item}`}
                          onClick={() => setCustomInterests((prev) => prev.filter((i) => i !== item))}
                        >
                          <X className="h-3 w-3" aria-hidden />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <label htmlFor="skill_add" className="label">
                  Add a skill
                </label>
                <div className="flex gap-2">
                  <select
                    id="skill_add"
                    className="input"
                    value={skillDraftId}
                    onChange={(e) => setSkillDraftId(e.target.value)}
                  >
                    <option value="">Select a skill</option>
                    {skillOptions
                      .filter((option) => !skills.some((s) => s.skill_id === option.id))
                      .map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.name} ({option.category})
                        </option>
                      ))}
                  </select>
                  <button type="button" className="btn btn-secondary shrink-0" onClick={addSkill} disabled={!skillDraftId}>
                    <Plus className="h-4 w-4" aria-hidden />
                    Add
                  </button>
                </div>
              </div>
              {skills.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted">
                  No skills added yet. You can add them now or later from your profile.
                </p>
              ) : (
                <ul className="space-y-2">
                  {skills.map((skill) => (
                    <li key={skill.skill_id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface-2/50 px-3 py-2.5">
                      <span className="min-w-[140px] flex-1 text-sm font-medium">{skill.name}</span>
                      <label className="sr-only" htmlFor={`prof-${skill.skill_id}`}>
                        Proficiency for {skill.name}
                      </label>
                      <select
                        id={`prof-${skill.skill_id}`}
                        className="input !w-auto !py-1.5"
                        value={skill.proficiency}
                        onChange={(e) =>
                          setSkills((prev) =>
                            prev.map((s) => (s.skill_id === skill.skill_id ? { ...s, proficiency: Number(e.target.value) } : s)),
                          )
                        }
                      >
                        {PROFICIENCY.map((p) => (
                          <option key={p.value} value={p.value}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm !px-2"
                        aria-label={`Remove ${skill.name}`}
                        onClick={() => setSkills((prev) => prev.filter((s) => s.skill_id !== skill.skill_id))}
                      >
                        <X className="h-4 w-4" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-6">
              <div>
                <p className="label">Learning goals (choose any)</p>
                <ChipPicker options={goals} selected={goalIds} onToggle={(id) => toggle(setGoalIds, id)} />
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <p className="label">Event formats</p>
                  <div className="flex flex-wrap gap-2">
                    {["online", "offline", "hybrid"].map((format) => {
                      const active = formats.has(format);
                      return (
                        <button
                          key={format}
                          type="button"
                          aria-pressed={active}
                          className={cn("chip capitalize", active && "chip-active")}
                          onClick={() =>
                            setFormats((prev) => {
                              const next = new Set(prev);
                              if (next.has(format)) next.delete(format);
                              else next.add(format);
                              return next;
                            })
                          }
                        >
                          {active && <Check className="h-3 w-3" aria-hidden />}
                          {format}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <p className="label">Team preference</p>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { value: "any", label: "Any" },
                      { value: "individual", label: "Individual" },
                      { value: "team", label: "Team" },
                    ].map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={teamMode === option.value}
                        className={cn("chip", teamMode === option.value && "chip-active")}
                        onClick={() => setTeamMode(option.value)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="label">Fee preference</p>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={freeOnly}
                      onChange={(e) => setFreeOnly(e.target.checked)}
                      className="h-4 w-4 accent-[rgb(var(--primary))]"
                    />
                    Show free events only
                  </label>
                </div>
                <div>
                  <p className="label">Preferred categories (optional)</p>
                  <p className="text-xs text-muted">You can set these in your profile later.</p>
                </div>
              </div>
              <p className="text-xs text-muted">Available categories: {categories.map((c) => c.name).join(", ")}</p>
            </div>
          )}

          {error && (
            <p className="mt-4 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger" role="alert">
              {error}
            </p>
          )}

          <div className="mt-6 flex items-center justify-between gap-3 border-t border-border pt-5">
            <button type="button" className="btn btn-ghost" onClick={goBack} disabled={step === 0 || saving}>
              <ArrowLeft className="h-4 w-4" aria-hidden />
              Back
            </button>
            <div className="flex items-center gap-2">
              <button type="button" className="btn btn-ghost" onClick={() => goNext(true)} disabled={saving}>
                Skip
              </button>
              <button type="button" className="btn btn-primary" onClick={() => goNext(false)} disabled={saving}>
                {saving ? "Saving…" : step === STEPS.length - 1 ? "Finish and see matches" : "Save and continue"}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
