"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";

import { CardsSkeleton, EmptyState, ErrorState } from "@/components/empty-state";
import { EventCard } from "@/components/event-card";
import { api, ApiError } from "@/lib/api";

export default function SavedPage() {
  const saved = useQuery({ queryKey: ["saved"], queryFn: api.users.saved });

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
