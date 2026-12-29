"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  ExternalLink,
  Flag,
  Info,
  MapPin,
  Shield,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { EmptyState, ErrorState } from "@/components/empty-state";
import { MatchBadge } from "@/components/match-badge";
import { RemindButton } from "@/components/remind-button";
import { SaveButton } from "@/components/save-button";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  EVENT_TYPE_LABELS,
  FEEDBACK_OPTIONS,
  FORMAT_LABELS,
  LEVEL_LABELS,
  RECOMMENDATION_LABELS,
  REGISTRATION_STATUS_LABELS,
  VERIFICATION_INFO,
  deadlineInfo,
  eventLocation,
  formatDateTime,
  formatEventDates,
  formatMoney,
} from "@/lib/format";
import { cn } from "@/lib/utils";

const FACTOR_LABELS: Array<{ key: keyof import("@/lib/types").MatchBreakdown; label: string }> = [
  { key: "interest_alignment", label: "Interest alignment" },
  { key: "skill_compatibility", label: "Skill compatibility" },
  { key: "learning_potential", label: "Learning potential" },
  { key: "experience_suitability", label: "Experience suitability" },
  { key: "eligibility_match", label: "Eligibility match" },
  { key: "location_availability", label: "Location and availability" },
  { key: "preferences", label: "Event preferences" },
];

function ChipList({ items, tone = "default" }: { items: string[]; tone?: "default" | "required" }) {
  if (items.length === 0) return <span className="text-sm text-muted">Not specified</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <span key={item} className={cn("glass badge", tone === "required" ? "text-secondary" : "text-fg")}>
          {item}
        </span>
      ))}
    </div>
  );
}

export function EventDetailView({ slug }: { slug: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const detail = useQuery({ queryKey: ["event", slug], queryFn: () => api.events.detail(slug) });
  const event = detail.data;

  const [regBusy, setRegBusy] = useState(false);
  const [regMessage, setRegMessage] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reportMessage, setReportMessage] = useState<string | null>(null);

  const feedback = useMutation({
    mutationFn: (type: string) => api.events.feedback(event?.id ?? "", type),
    onSuccess: (_, type) => {
      setFeedbackMessage(
        type === "incorrect_info"
          ? "Thanks. This listing will be reviewed by a moderator."
          : "Feedback saved. Your future recommendations will adjust.",
      );
      void queryClient.invalidateQueries({ queryKey: ["recommended"] });
      void queryClient.invalidateQueries({ queryKey: ["event", slug] });
    },
    onError: (err) => {
      setFeedbackMessage(err instanceof ApiError ? err.message : "Could not save feedback.");
    },
  });

  if (detail.isLoading) {
    return <div className="card h-96 animate-pulse bg-surface-2/60" aria-label="Loading event" />;
  }
  if (detail.error) {
    const notFound = detail.error instanceof ApiError && detail.error.status === 404;
    if (notFound) {
      return (
        <EmptyState
          title="Event not found"
          description="This listing may have been removed, or it is not published."
          action={
            <Link href="/explore" className="btn btn-primary btn-sm">
              Back to Explore
            </Link>
          }
        />
      );
    }
    return (
      <ErrorState
        message={detail.error instanceof ApiError ? detail.error.message : "Could not load this event."}
        onRetry={() => void detail.refetch()}
      />
    );
  }
  if (!event) return null;

  const deadline = deadlineInfo(event.registration_deadline, event.registration_status);
  const verification = VERIFICATION_INFO[event.verification_status] ?? { label: "Unverified", tone: "text-muted" };
  const isFree = !event.registration_fee;
  const registrationClosed = ["closed", "completed", "cancelled"].includes(event.registration_status);
  const canRegister = Boolean(event.registration_url) && !registrationClosed;
  const match = event.match;

  async function handleRegister() {
    if (!event?.registration_url) return;
    if (!user) {
      // Guests go straight to the official page. No login is needed to register.
      window.open(event.registration_url, "_blank", "noopener,noreferrer");
      setRegMessage(
        "You will be sent to the official registration page. A click does not confirm your registration - finish the steps on the official page.",
      );
      return;
    }
    setRegBusy(true);
    setRegMessage(null);
    // Open the tab synchronously so popup blockers allow it after the async tracking call.
    const tab = window.open("about:blank", "_blank");
    if (tab) {
      try {
        tab.opener = null;
      } catch {
        // Ignore.
      }
    }
    try {
      const result = await api.registrations.click(event.id);
      if (tab) tab.location.href = result.registration_url;
      else window.location.href = result.registration_url;
      setRegMessage(result.note);
    } catch (err) {
      tab?.close();
      setRegMessage(err instanceof ApiError ? err.message : "Could not open the registration page.");
    } finally {
      setRegBusy(false);
    }
  }

  async function submitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!reportReason.trim()) return;
    try {
      await api.events.report(event!.id, reportReason.trim());
      setReportMessage("Report submitted. Thank you for helping keep listings accurate.");
      setReportReason("");
      setReportOpen(false);
    } catch (err) {
      setReportMessage(err instanceof ApiError ? err.message : "Could not submit the report.");
    }
  }

  return (
    <div className="space-y-6">
      <Link href="/explore" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Back to Explore
      </Link>

      <div className="card relative overflow-hidden">
        <div className="border-b border-border/40 bg-[radial-gradient(circle_at_top_left,rgb(var(--primary)/0.3),transparent_60%)] px-5 py-6 sm:px-7">
          <div className="flex flex-wrap items-center gap-2">
            <span className="glass badge text-muted">{EVENT_TYPE_LABELS[event.event_type] ?? event.event_type}</span>
            <span className="glass badge text-muted">{FORMAT_LABELS[event.format] ?? event.format}</span>
            {match && <MatchBadge score={match.score} />}
            <span className={cn("badge", isFree ? "bg-success/15 text-success" : "bg-warning/15 text-warning")}>
              {isFree ? "Free" : formatMoney(event.registration_fee, event.currency)}
            </span>
          </div>
          <h1 className="mt-4 font-display text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{event.title}</h1>
          <p className="mt-2 text-sm text-muted">
            by <span className="text-fg">{event.organizer_name}</span>
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-4 w-4" aria-hidden />
              {eventLocation(event)}
              {event.distance_km !== null && event.distance_km !== undefined && event.format !== "online" && (
                <span className="text-secondary">· {Math.round(event.distance_km)} km away</span>
              )}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-4 w-4" aria-hidden />
              {formatEventDates(event)}
            </span>
            <span className={cn("inline-flex items-center gap-1.5 font-medium", deadline.tone === "danger" ? "text-danger" : deadline.tone === "warning" ? "text-warning" : "text-muted")}>
              <Clock className="h-4 w-4" aria-hidden />
              {deadline.text}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 sm:px-7">
          <div className="flex items-center gap-2">
            <span className={cn("glass badge", verification.tone)}>
              {verification.tone === "text-warning" || verification.tone === "text-danger" ? (
                <AlertTriangle className="h-3 w-3" aria-hidden />
              ) : (
                <Shield className="h-3 w-3" aria-hidden />
              )}
              {verification.label}
            </span>
            <span className="glass badge text-muted">
              Registration: {REGISTRATION_STATUS_LABELS[event.registration_status] ?? event.registration_status}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <RemindButton eventId={event.id} />
            <SaveButton eventId={event.id} initialSaved={event.is_saved} />
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="card p-5 sm:p-6" aria-label="About this event">
            <h2 className="section-title">About this opportunity</h2>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-muted">
              {event.description || "No description was provided for this event."}
            </p>
            {event.categories.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {event.category_names.map((name) => (
                  <span key={name} className="chip !py-1">
                    {name}
                  </span>
                ))}
              </div>
            )}
          </section>

          <section className="card p-5 sm:p-6" aria-label="Event details">
            <h2 className="section-title">Details</h2>
            <dl className="mt-4 grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="label">Starts</dt>
                <dd>{formatDateTime(event.event_start)}</dd>
              </div>
              <div>
                <dt className="label">Ends</dt>
                <dd>{formatDateTime(event.event_end)}</dd>
              </div>
              <div>
                <dt className="label">Registration deadline</dt>
                <dd className={cn(deadline.tone === "danger" && "text-danger", deadline.tone === "warning" && "text-warning")}>
                  {formatDateTime(event.registration_deadline)}
                </dd>
              </div>
              <div>
                <dt className="label">Venue</dt>
                <dd>{event.format === "online" ? "Online" : event.venue_name || eventLocation(event)}</dd>
              </div>
              <div>
                <dt className="label">Experience level</dt>
                <dd>{LEVEL_LABELS[event.experience_level] ?? event.experience_level}</dd>
              </div>
              <div>
                <dt className="label">Team size</dt>
                <dd className="inline-flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-muted" aria-hidden />
                  {event.max_team_size && event.max_team_size > 1
                    ? `${event.min_team_size ?? 1}–${event.max_team_size} members`
                    : event.max_team_size === 1
                      ? "Individual"
                      : "Not listed"}
                </dd>
              </div>
              <div>
                <dt className="label">Registration fee</dt>
                <dd>{isFree ? "Free" : formatMoney(event.registration_fee, event.currency)}</dd>
              </div>
              <div>
                <dt className="label">Prize pool</dt>
                <dd>{event.prize_pool ? formatMoney(event.prize_pool, event.prize_currency) : "Not announced"}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="label">Eligibility</dt>
                <dd className="text-muted">{event.eligibility || "Not specified by the organizer."}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="label">Required skills</dt>
                <dd>
                  <ChipList items={event.required_skills} tone="required" />
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="label">Preferred skills</dt>
                <dd>
                  <ChipList items={event.preferred_skills} />
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="label">What you can learn</dt>
                <dd>
                  <ChipList items={event.learning_outcomes} />
                </dd>
              </div>
            </dl>
          </section>

          <section className="card p-5 sm:p-6" aria-label="Verification and sources">
            <h2 className="section-title">Verification and sources</h2>
            <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="label">Verification status</dt>
                <dd className={verification.tone}>{verification.label}</dd>
              </div>
              <div>
                <dt className="label">Last verified</dt>
                <dd>{event.last_verified_at ? formatDateTime(event.last_verified_at) : "Not yet verified"}</dd>
              </div>
              <div>
                <dt className="label">Last updated</dt>
                <dd>{formatDateTime(event.last_updated_at)}</dd>
              </div>
              <div>
                <dt className="label">Discovered</dt>
                <dd>{formatDateTime(event.discovered_at)}</dd>
              </div>
              {event.official_website && (
                <div className="sm:col-span-2">
                  <dt className="label">Organizer website</dt>
                  <dd>
                    <a href={event.official_website} target="_blank" rel="noopener noreferrer nofollow" className="link inline-flex items-center gap-1">
                      {event.official_website}
                      <ExternalLink className="h-3 w-3" aria-hidden />
                    </a>
                  </dd>
                </div>
              )}
            </dl>
            {event.sources.length > 0 && (
              <div className="mt-5">
                <p className="label">Listed sources</p>
                <ul className="space-y-1.5 text-sm">
                  {event.sources.map((source) => (
                    <li key={source.id} className="flex flex-wrap items-center gap-2">
                      <span className="glass badge font-mono text-muted">{source.source_name}</span>
                      <a href={source.source_url} target="_blank" rel="noopener noreferrer nofollow" className="link break-all text-xs">
                        {source.source_url}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="mt-4 flex items-start gap-1.5 text-xs text-muted">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              Verification is based on source evidence. Always confirm details on the official registration page before you pay or share personal data.
            </p>
            <div className="mt-4 border-t border-border pt-4">
              {!user ? (
                <Link href="/login" className="link text-xs">
                  Log in to report a suspicious listing
                </Link>
              ) : !reportOpen ? (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReportOpen(true)}>
                  <Flag className="h-3.5 w-3.5" aria-hidden />
                  Report suspicious listing
                </button>
              ) : (
                <form onSubmit={submitReport} className="space-y-2">
                  <label htmlFor="report_reason" className="label">
                    What looks wrong?
                  </label>
                  <textarea
                    id="report_reason"
                    className="input min-h-[80px]"
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    placeholder="e.g. registration link does not open, wrong dates, not a real event…"
                    required
                  />
                  <div className="flex gap-2">
                    <button type="submit" className="btn btn-primary btn-sm">
                      Submit report
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReportOpen(false)}>
                      Cancel
                    </button>
                  </div>
                </form>
              )}
              {reportMessage && <p className="mt-2 text-xs text-muted">{reportMessage}</p>}
            </div>
          </section>
        </div>

        <aside className="space-y-6">
          <section className="card p-5" aria-label="Your match">
            <h2 className="section-title">Your match</h2>
            {match ? (
              <>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="font-display text-4xl font-semibold tracking-tight">{Math.round(match.score)}%</span>
                  <span className="text-sm text-muted">
                    {RECOMMENDATION_LABELS[match.recommendation_type] ?? "Recommended"}
                  </span>
                </div>
                <div
                  className={cn(
                    "mt-3 rounded-xl border px-3 py-2 text-xs",
                    match.eligibility === "eligible" && "border-success/40 bg-success/10 text-success",
                    match.eligibility === "unknown" && "border-warning/40 bg-warning/10 text-warning",
                    match.eligibility === "not_eligible" && "border-danger/40 bg-danger/10 text-danger",
                  )}
                >
                  <p className="font-semibold">
                    {match.eligibility === "eligible" && "You meet the published eligibility rules"}
                    {match.eligibility === "unknown" && "Eligibility needs confirmation"}
                    {match.eligibility === "not_eligible" && "You may not be eligible"}
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {match.eligibility_reasons.slice(0, 3).map((reason) => (
                      <li key={reason}>• {reason}</li>
                    ))}
                  </ul>
                </div>

                <h3 className="label mt-4">Why we suggest it</h3>
                <ul className="space-y-1.5 text-sm text-muted">
                  {match.explanations.map((reason, index) => (
                    <li key={index} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden />
                      <span>{reason}</span>
                    </li>
                  ))}
                </ul>

                <h3 className="label mt-5">Score breakdown</h3>
                <ul className="space-y-2.5">
                  {FACTOR_LABELS.map((factor) => {
                    const value = match.breakdown[factor.key];
                    return (
                      <li key={factor.key}>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted">{factor.label}</span>
                          <span className="font-mono text-fg">
                            {Math.round(value)} <span className="text-muted">× {Math.round((match.weights[factor.key] ?? 0) * 100)}%</span>
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2/60">
                          <div className="h-full rounded-full bg-gradient-to-r from-primary to-secondary" style={{ width: `${Math.max(2, Math.min(100, value))}%` }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : (
              <div className="mt-3 space-y-3 text-sm text-muted">
                <p>Log in to see your personal match score and explanation for this opportunity.</p>
                <Link href="/login" className="btn btn-secondary btn-sm">
                  Log in
                </Link>
              </div>
            )}
          </section>

          <section className="card p-5" aria-label="Registration">
            <h2 className="section-title">Registration</h2>
            <p className="mt-2 text-sm text-muted">
              Status: <span className="text-fg">{REGISTRATION_STATUS_LABELS[event.registration_status] ?? event.registration_status}</span>
            </p>
            {event.registration_deadline && (
              <p className="mt-1 text-sm text-muted">
                Deadline: <span className="text-fg">{formatDateTime(event.registration_deadline)}</span>
              </p>
            )}
            <button type="button" className="btn btn-primary mt-4 w-full" onClick={handleRegister} disabled={!canRegister || regBusy}>
              <ExternalLink className="h-4 w-4" aria-hidden />
              {regBusy ? "Opening…" : "Go to official registration"}
            </button>
            {!canRegister && (
              <p className="mt-2 text-xs text-muted">
                {registrationClosed
                  ? "Registration is closed for this event."
                  : "No official registration link is available yet."}
              </p>
            )}
            {regMessage && (
              <p className="mt-3 rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-muted" role="status">
                {regMessage}
              </p>
            )}
            {event.official_website && (
              <a href={event.official_website} target="_blank" rel="noopener noreferrer nofollow" className="link mt-3 inline-flex items-center gap-1 text-xs">
                Visit organizer website
                <ExternalLink className="h-3 w-3" aria-hidden />
              </a>
            )}
            <p className="mt-3 text-[11px] leading-relaxed text-muted">
              HackRadar sends you to the official page. A click does not mean you are registered. HackRadar never asks for your account passwords or OTPs.
            </p>
          </section>

          <section className="card p-5" aria-label="Recommendation feedback">
            <h2 className="section-title">Tune your recommendations</h2>
            {user ? (
              <>
                <p className="mt-2 text-xs text-muted">Tell us how this suggestion fits you. This changes your future ranking.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {FEEDBACK_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      className="chip"
                      disabled={feedback.isPending}
                      onClick={() => feedback.mutate(option.value)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                {feedbackMessage && (
                  <p className="mt-3 text-xs text-secondary" role="status">
                    {feedbackMessage}
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="mt-2 text-xs text-muted">
                  Log in to rate suggestions and see your personal match score. Browsing and registration stay open.
                </p>
                <Link href="/login" className="btn btn-secondary btn-sm mt-3">
                  Log in
                </Link>
              </>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
