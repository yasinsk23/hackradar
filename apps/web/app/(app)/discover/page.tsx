"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, BellRing, RefreshCw, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { CardsSkeleton, EmptyState, ErrorState } from "@/components/empty-state";
import { EventCard } from "@/components/event-card";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { EventItem } from "@/lib/types";

function uniqueById(events: EventItem[]): EventItem[] {
  const seen = new Set<string>();
  const result: EventItem[] = [];
  for (const event of events) {
    if (seen.has(event.id)) continue;
    seen.add(event.id);
    result.push(event);
  }
  return result;
}

function Section({
  title,
  subtitle,
  events,
  emptyText,
  href,
  limit = 6,
}: {
  title: string;
  subtitle?: string;
  events: EventItem[];
  emptyText?: string;
  href?: string;
  limit?: number;
}) {
  if (events.length === 0 && !emptyText) return null;
  return (
    <section aria-label={title}>
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="section-title">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
        </div>
        {href && (
          <Link href={href} className="link inline-flex shrink-0 items-center gap-1 text-xs font-medium">
            View all <ArrowRight className="h-3 w-3" aria-hidden />
          </Link>
        )}
      </div>
      {events.length === 0 ? (
        <div className="card px-5 py-6 text-sm text-muted">{emptyText}</div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {events.slice(0, limit).map((event) => (
            <EventCard key={event.id} event={event} />
          ))}
        </div>
      )}
    </section>
  );
}

export default function DiscoverPage() {
  const { user, loading } = useAuth();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);

  const profile = useQuery({ queryKey: ["profile"], queryFn: api.users.profile, enabled: !!user });
  const recommended = useQuery({
    queryKey: ["recommended"],
    queryFn: () => api.events.recommended({ limit: 30 }),
    enabled: !!user,
  });
  const deadlines = useQuery({ queryKey: ["deadlines"], queryFn: api.events.deadlines });
  const newest = useQuery({
    queryKey: ["events", { sort: "newest", page_size: 6 }],
    queryFn: () => api.events.list({ sort: "newest", page_size: 6 }),
  });
  const startingSoon = useQuery({
    queryKey: ["events", { sort: "upcoming", page_size: 6 }],
    queryFn: () => api.events.list({ sort: "upcoming", page_size: 6 }),
    enabled: !user,
  });
  const saved = useQuery({ queryKey: ["saved"], queryFn: api.users.saved, enabled: !!user });

  const items = recommended.data?.items ?? [];
  const topMatches = items.filter((e) => ["best_skill_match", "high_priority"].includes(e.match?.recommendation_type ?? ""));
  const growth = items.filter((e) => e.match?.recommendation_type === "skill_growth");
  const stretch = items.filter((e) => e.match?.recommendation_type === "stretch");
  const nearby = items.filter((e) => e.match?.recommendation_type === "nearby");
  const closingSoon = deadlines.data
    ? uniqueById([
        ...deadlines.data.closing_today,
        ...deadlines.data.closing_tomorrow,
        ...deadlines.data.closing_in_three_days,
        ...deadlines.data.closing_this_week,
      ])
    : [];

  const firstName = (user?.full_name ?? "").split(" ")[0] || "there";
  const completion = profile.data?.completion_percent ?? 0;
  const hasPreferences = (profile.data?.skills.length ?? 0) > 0 || (profile.data?.interest_ids.length ?? 0) > 0;

  async function refreshRecommendations() {
    setRefreshing(true);
    try {
      await queryClient.invalidateQueries({ queryKey: ["recommended"] });
      await queryClient.invalidateQueries({ queryKey: ["deadlines"] });
      await queryClient.refetchQueries({ queryKey: ["recommended"] });
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-secondary">Discover</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight sm:text-3xl">
            {user ? `Hi ${firstName}, here is your radar` : "Find your next opportunity"}
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            {user
              ? "Opportunities matched to your skills, interests and goals."
              : "Browse live hackathons, workshops and competitions. No account needed."}
          </p>
        </div>
        {user && (
          <button type="button" className="btn btn-secondary" onClick={refreshRecommendations} disabled={refreshing}>
            <RefreshCw className={refreshing ? "h-4 w-4 animate-spin" : "h-4 w-4"} aria-hidden />
            Refresh recommendations
          </button>
        )}
      </div>

      {!loading && !user && (
        <section className="card flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between" aria-label="Optional login">
          <div className="flex items-start gap-3">
            <span className="app-icon h-9 w-9 shrink-0 rounded-2xl">
              <BellRing className="h-4 w-4" aria-hidden />
            </span>
            <div>
              <h2 className="section-title">Log in only when you want extras</h2>
              <p className="mt-1 text-sm text-muted">
                Browsing is open to everyone. Log in to save events and get deadline reminders. Profile details are
                optional and only help improve matches.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link href="/login" className="btn btn-secondary btn-sm">
              Log in
            </Link>
            <Link href="/signup" className="btn btn-primary btn-sm">
              Create account
            </Link>
          </div>
        </section>
      )}

      {user && profile.data && completion < 100 && (
        <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex-1">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">Optional profile details</span>
              <span className="font-mono text-muted">{completion}%</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2/60" role="progressbar" aria-valuenow={completion} aria-valuemin={0} aria-valuemax={100} aria-label="Profile completion">
              <div className="h-full rounded-full bg-gradient-to-r from-primary to-secondary" style={{ width: `${completion}%` }} />
            </div>
            <p className="mt-1.5 text-xs text-muted">
              Nothing here is required. Add details only if you want sharper matches.
            </p>
          </div>
          <Link href="/profile" className="btn btn-secondary btn-sm shrink-0">
            Add details
          </Link>
        </div>
      )}

      {!loading && !user && (
        <>
          {startingSoon.isLoading && <CardsSkeleton count={6} />}
          {startingSoon.error && (
            <ErrorState
              message={startingSoon.error instanceof ApiError ? startingSoon.error.message : "Could not load events."}
              onRetry={() => void startingSoon.refetch()}
            />
          )}
          {startingSoon.data && startingSoon.data.items.length === 0 && (
            <EmptyState title="No events yet" description="New opportunities will show up here as they are discovered." />
          )}
          {startingSoon.data && startingSoon.data.items.length > 0 && (
            <Section
              title="Starting soon"
              subtitle="Live opportunities from public sources"
              events={startingSoon.data.items}
              href="/explore"
            />
          )}
        </>
      )}

      {user && recommended.isLoading && <CardsSkeleton count={6} />}
      {user && recommended.error && (
        <ErrorState
          message={recommended.error instanceof ApiError ? recommended.error.message : "Could not load recommendations."}
          onRetry={() => void recommended.refetch()}
        />
      )}

      {user && !recommended.isLoading && !recommended.error && items.length === 0 && (
        <EmptyState
          title="No matches yet"
          description="Add a few optional interests, skills and learning goals to your profile. We will find opportunities that fit you."
          action={
            <Link href="/profile" className="btn btn-primary btn-sm">
              Edit profile
            </Link>
          }
        />
      )}

      {user && items.length > 0 && (
        <>
          <Section
            title="Top matches"
            subtitle="Strong fit with your skills and interests, or closing soon"
            events={topMatches}
            emptyText={hasPreferences ? "No top matches yet. Try adding more skills or interests." : "Add skills and interests to see your best matches."}
          />
          <Section title="Skill growth opportunities" subtitle="Learn something new" events={growth} />
          <Section title="Stretch opportunities" subtitle="Grow beyond your current level" events={stretch} />
          <Section title="Nearby opportunities" subtitle="Within your travel radius" events={nearby} />
        </>
      )}

      <Section
        title="Closing soon"
        subtitle="Registration deadlines in the next 7 days"
        events={closingSoon}
        emptyText="No registration deadlines in the next 7 days."
        href="/deadlines"
      />
      <Section
        title="Recently discovered"
        subtitle="Newest opportunities in the database"
        events={newest.data?.items ?? []}
        emptyText="No events yet."
        href="/explore"
      />

      {user && (
        <section aria-label="Saved opportunities">
          <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
            <div>
              <h2 className="section-title flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" aria-hidden />
                Saved opportunities
              </h2>
              <p className="mt-1 text-sm text-muted">
                {saved.data?.length ? `${saved.data.length} saved event${saved.data.length === 1 ? "" : "s"}` : "You have not saved any events yet."}
              </p>
            </div>
            <Link href="/saved" className="btn btn-secondary btn-sm">
              Open saved
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
