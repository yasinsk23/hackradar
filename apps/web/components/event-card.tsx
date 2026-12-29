import { AlertTriangle, Calendar, Clock, MapPin, Shield, Trophy, Users } from "lucide-react";
import Link from "next/link";

import { MatchBadge } from "@/components/match-badge";
import { SaveButton } from "@/components/save-button";
import {
  EVENT_TYPE_LABELS,
  FORMAT_LABELS,
  LEVEL_LABELS,
  VERIFICATION_INFO,
  deadlineInfo,
  eventLocation,
  formatEventDates,
  formatMoney,
} from "@/lib/format";
import type { EventItem } from "@/lib/types";
import { cn } from "@/lib/utils";

const DEADLINE_TONES: Record<string, string> = {
  danger: "text-danger",
  warning: "text-warning",
  muted: "text-muted",
  success: "text-success",
};

export function EventCard({ event, showType = true }: { event: EventItem; showType?: boolean }) {
  const deadline = deadlineInfo(event.registration_deadline, event.registration_status);
  const verification = VERIFICATION_INFO[event.verification_status] ?? { label: "Unverified", tone: "text-muted" };
  const isFree = !event.registration_fee;
  const typeLabel = EVENT_TYPE_LABELS[event.event_type] ?? event.event_type;

  return (
    <article className="card card-hover relative flex h-full flex-col overflow-hidden">
      <div className="relative h-28 border-b border-border/40 bg-surface-2/40">
        {event.banner_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={event.banner_url} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-between bg-[radial-gradient(circle_at_top_left,rgb(var(--primary)/0.3),transparent_65%)] px-4">
            <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-muted">
              <Trophy className="h-4 w-4 text-primary" aria-hidden />
              {showType ? typeLabel : event.category_names[0] ?? "Opportunity"}
            </div>
            <span className="glass rounded-full px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-secondary">
              {FORMAT_LABELS[event.format] ?? event.format}
            </span>
          </div>
        )}
        <div className="absolute right-3 top-3">
          <SaveButton eventId={event.id} initialSaved={event.is_saved} compact />
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="glass badge text-muted">{typeLabel}</span>
          {event.match && <MatchBadge score={event.match.score} />}
          <span className={cn("badge", isFree ? "bg-success/15 text-success" : "bg-warning/15 text-warning")}>
            {isFree ? "Free" : formatMoney(event.registration_fee, event.currency)}
          </span>
        </div>

        <div>
          <h3 className="font-display text-base font-semibold leading-snug text-fg">
            <Link href={`/events/${event.slug}`} className="hover:text-primary">
              {event.title}
            </Link>
          </h3>
          <p className="mt-1 line-clamp-1 text-xs text-muted">{event.organizer_name}</p>
        </div>

        <div className="mt-auto space-y-1.5 text-xs text-muted">
          <div className="flex items-center gap-2">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="truncate">
              {eventLocation(event)}
              {event.distance_km !== null && event.distance_km !== undefined && (
                <span className="text-secondary"> · {Math.round(event.distance_km)} km away</span>
              )}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>{formatEventDates(event)}</span>
          </div>
          <div className={cn("flex items-center gap-2 font-medium", DEADLINE_TONES[deadline.tone])}>
            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>{deadline.text}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/40 pt-3 text-[11px]">
          <span className={cn("inline-flex items-center gap-1", verification.tone)}>
            {verification.tone === "text-warning" ? (
              <AlertTriangle className="h-3 w-3" aria-hidden />
            ) : (
              <Shield className="h-3 w-3" aria-hidden />
            )}
            {verification.label}
          </span>
          <span className="inline-flex items-center gap-1 text-muted">
            <Users className="h-3 w-3" aria-hidden />
            {event.max_team_size && event.max_team_size > 1
              ? `${event.min_team_size ?? 1}–${event.max_team_size} members`
              : event.max_team_size === 1
                ? "Individual"
                : "Team size not listed"}
          </span>
          <span className="badge bg-surface-2/60 text-muted">{LEVEL_LABELS[event.experience_level] ?? event.experience_level}</span>
        </div>
      </div>
    </article>
  );
}
