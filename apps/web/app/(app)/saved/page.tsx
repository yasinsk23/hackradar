"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";

import { CardsSkeleton, EmptyState, ErrorState } from "@/components/empty-state";
import { EventCard } from "@/components/event-card";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function SavedPage() {
  const { user, loading } = useAuth();
  const saved = useQuery({ queryKey: ["saved"], queryFn: api.users.saved, enabled: !!user });

  if (loading) return <CardsSkeleton count={3} />;

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-secondary">Saved</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight sm:text-3xl">Your saved opportunities</h1>
        </div>
        <EmptyState
          title="Log in to keep a saved list"
          description="You can browse without an account. Log in when you want to bookmark events and get deadline reminders."
          action={
            <Link href="/login" className="btn btn-primary btn-sm">
              Log in
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-secondary">Saved</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight sm:text-3xl">Your saved opportunities</h1>
        <p className="mt-1.5 text-sm text-muted">Events you bookmarked. Check deadlines before they close.</p>
      </div>

      {saved.isLoading ? (
        <CardsSkeleton count={3} />
      ) : saved.error ? (
        <ErrorState
          message={saved.error instanceof ApiError ? saved.error.message : "Could not load saved events."}
          onRetry={() => void saved.refetch()}
        />
      ) : (saved.data?.length ?? 0) === 0 ? (
        <EmptyState
          title="Nothing saved yet"
          description="Tap the bookmark icon on any event card to keep it here."
          action={
            <Link href="/explore" className="btn btn-primary btn-sm">
              Explore opportunities
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {saved.data!.map((event) => (
            <EventCard key={event.id} event={event} />
          ))}
        </div>
      )}
    </div>
  );
}
