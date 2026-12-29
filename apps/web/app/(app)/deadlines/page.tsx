"use client";

import { useQuery } from "@tanstack/react-query";

import { CardsSkeleton, ErrorState } from "@/components/empty-state";
import { EventCard } from "@/components/event-card";
import { api, ApiError } from "@/lib/api";
import type { EventItem } from "@/lib/types";

const BUCKETS: Array<{ key: keyof import("@/lib/types").DeadlineBuckets; title: string; subtitle: string }> = [
  { key: "closing_today", title: "Closing today", subtitle: "Registration ends within 24 hours" },
  { key: "closing_tomorrow", title: "Closing tomorrow", subtitle: "Registration ends in 24–48 hours" },
  { key: "closing_in_three_days", title: "Closing within 3 days", subtitle: "Registration ends in 2–3 days" },
  { key: "closing_this_week", title: "Closing this week", subtitle: "Registration ends in 3–7 days" },
  { key: "opening_soon", title: "Registration opening soon", subtitle: "Opens in the next 14 days" },
  { key: "starting_soon", title: "Starting soon", subtitle: "Event starts in the next 7 days" },
];

export default function DeadlinesPage() {
  const deadlines = useQuery({ queryKey: ["deadlines"], queryFn: api.events.deadlines });

  return (
    <div className="space-y-8">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-secondary">Deadline Radar</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight sm:text-3xl">Never miss a deadline</h1>
        <p className="mt-1.5 text-sm text-muted">
          Registration deadlines and start dates, sorted by urgency. Times are shown in your local timezone.
        </p>
      </div>

      {deadlines.isLoading && <CardsSkeleton count={6} />}
      {deadlines.error && (
        <ErrorState
          message={deadlines.error instanceof ApiError ? deadlines.error.message : "Could not load deadlines."}
          onRetry={() => void deadlines.refetch()}
        />
      )}
      {deadlines.data &&
        BUCKETS.map((bucket) => {
          const events: EventItem[] = deadlines.data[bucket.key];
          if (events.length === 0) return null;
          return (
            <section key={bucket.key} aria-label={bucket.title}>
              <div className="mb-3">
                <h2 className="section-title">{bucket.title}</h2>
                <p className="mt-0.5 text-xs text-muted">{bucket.subtitle}</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {events.map((event) => (
                  <EventCard key={event.id} event={event} />
                ))}
              </div>
            </section>
          );
        })}
    </div>
  );
}
