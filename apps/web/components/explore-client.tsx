"use client";

import { useQuery } from "@tanstack/react-query";
import { MapPin, Search, X } from "lucide-react";
import { useMemo, useState } from "react";

import { CardsSkeleton, EmptyState, ErrorState } from "@/components/empty-state";
import { EventCard } from "@/components/event-card";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { EventQuery } from "@/lib/types";
import { cn } from "@/lib/utils";

const TYPES = [
  { value: "", label: "All types" },
  { value: "hackathon", label: "Hackathon" },
  { value: "tech_fest", label: "Tech Fest" },
  { value: "coding_competition", label: "Coding Competition" },
  { value: "workshop", label: "Workshop" },
  { value: "bootcamp", label: "Bootcamp" },
  { value: "innovation_challenge", label: "Innovation Challenge" },
  { value: "conference", label: "Conference" },
];

const FORMATS = [
  { value: "", label: "Any format" },
  { value: "online", label: "Online" },
  { value: "offline", label: "Offline" },
  { value: "hybrid", label: "Hybrid" },
];

const LEVELS = [
  { value: "", label: "All levels" },
  { value: "beginner", label: "Beginner friendly" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
];

const RADII = [10, 25, 50, 100, 250];

export function ExploreClient({
  initialEventType = "",
  initialCategory = "",
}: {
  initialEventType?: string;
  initialCategory?: string;
}) {
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [eventType, setEventType] = useState(initialEventType);
  const [format, setFormat] = useState("");
  const [level, setLevel] = useState("");
  const [category, setCategory] = useState(initialCategory);
  const [freeOnly, setFreeOnly] = useState(false);
  const [sort, setSort] = useState<EventQuery["sort"]>("upcoming");
  const [page, setPage] = useState(1);
  const [nearby, setNearby] = useState(false);
  const [radius, setRadius] = useState(50);

  const { user } = useAuth();
  const taxonomy = useQuery({ queryKey: ["taxonomy"], queryFn: api.meta.taxonomy });
  const profile = useQuery({ queryKey: ["profile"], queryFn: api.users.profile, enabled: !!user });

  const query: EventQuery = {
    q: q || undefined,
    event_type: eventType || undefined,
    format: format || undefined,
    level: level || undefined,
    category: category || undefined,
    free: freeOnly ? true : undefined,
    sort,
    page,
    page_size: 12,
  };

  const events = useQuery({
    queryKey: ["events", query],
    queryFn: () => api.events.list(query),
    enabled: !nearby,
  });

  const lat = profile.data?.latitude ?? null;
  const lng = profile.data?.longitude ?? null;
  const hasLocation = lat !== null && lng !== null;

  const nearbyQuery = useQuery({
    queryKey: ["events", "nearby", radius, lat, lng],
    queryFn: () => api.events.nearby({ lat: lat as number, lng: lng as number, radius_km: radius, page_size: 24 }),
    enabled: nearby && hasLocation,
  });

  const categories = useMemo(
    () => (taxonomy.data?.categories ?? []).filter((c) => c.slug !== "game-dev" || true),
    [taxonomy.data],
  );

  const activeFilterCount =
    (q ? 1 : 0) + (eventType ? 1 : 0) + (format ? 1 : 0) + (level ? 1 : 0) + (category ? 1 : 0) + (freeOnly ? 1 : 0);

  function resetFilters() {
    setQ("");
    setQInput("");
    setEventType("");
    setFormat("");
    setLevel("");
    setCategory("");
    setFreeOnly(false);
    setSort("upcoming");
    setPage(1);
  }

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    setQ(qInput.trim());
    setPage(1);
  }

  const totalPages = events.data ? Math.max(1, Math.ceil(events.data.total / events.data.page_size)) : 1;

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-secondary">Explore</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight sm:text-3xl">Find opportunities</h1>
        <p className="mt-1.5 text-sm text-muted">
          Search by title, organizer, city or topic. Filter by type, format, level and fee.
        </p>
      </div>

      <form onSubmit={submitSearch} className="card space-y-4 p-4" role="search">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
            <label htmlFor="search" className="sr-only">
              Search opportunities
            </label>
            <input
              id="search"
              className="input !pl-9"
              placeholder="AI hackathons, Python workshops, Hyderabad…"
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary shrink-0">
            <Search className="h-4 w-4" aria-hidden />
            Search
          </button>
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Categories">
          <button type="button" className={cn("chip", category === "" && "chip-active")} onClick={() => { setCategory(""); setPage(1); }}>
            All categories
          </button>
          {categories.map((c) => (
            <button
              key={c.slug}
              type="button"
              className={cn("chip", category === c.slug && "chip-active")}
              onClick={() => {
                setCategory(category === c.slug ? "" : c.slug);
                setPage(1);
              }}
            >
              {c.name}
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label htmlFor="filter_type" className="label">
              Type
            </label>
            <select id="filter_type" className="input" value={eventType} onChange={(e) => { setEventType(e.target.value); setPage(1); }}>
              {TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="filter_format" className="label">
              Format
            </label>
            <select id="filter_format" className="input" value={format} onChange={(e) => { setFormat(e.target.value); setPage(1); }}>
              {FORMATS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="filter_level" className="label">
              Level
            </label>
            <select id="filter_level" className="input" value={level} onChange={(e) => { setLevel(e.target.value); setPage(1); }}>
              {LEVELS.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="filter_sort" className="label">
              Sort by
            </label>
            <select
              id="filter_sort"
              className="input"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as EventQuery["sort"]);
                setPage(1);
              }}
            >
              <option value="upcoming">Starting soon</option>
              <option value="deadline">Registration deadline</option>
              <option value="newest">Recently discovered</option>
            </select>
          </div>
          <div className="flex items-end gap-2">
            <label className="inline-flex h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface-2 px-3 text-sm">
              <input
                type="checkbox"
                checked={freeOnly}
                onChange={(e) => {
                  setFreeOnly(e.target.checked);
                  setPage(1);
                }}
                className="h-4 w-4 accent-[rgb(var(--primary))]"
              />
              Free only
            </label>
            {activeFilterCount > 0 && (
              <button type="button" className="btn btn-ghost h-[42px] !px-2" onClick={resetFilters} aria-label="Clear filters" title="Clear filters">
                <X className="h-4 w-4" aria-hidden />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
          <button
            type="button"
            className={cn("chip", nearby && "chip-active")}
            aria-pressed={nearby}
            onClick={() => setNearby((v) => !v)}
          >
            <MapPin className="h-3.5 w-3.5" aria-hidden />
            Nearby only
          </button>
          {nearby && (
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Travel radius">
              {RADII.map((r) => (
                <button key={r} type="button" className={cn("chip", radius === r && "chip-active")} onClick={() => setRadius(r)}>
                  {r} km
                </button>
              ))}
            </div>
          )}
          {nearby && !hasLocation && (
            <span className="text-xs text-warning">Add your location in Profile to use nearby search.</span>
          )}
        </div>
      </form>

      {nearby ? (
        !hasLocation ? (
          <EmptyState
            title="Location not set"
            description="Add your location in your profile (use the 'Use my current location' button) to find offline events near you."
          />
        ) : nearbyQuery.isLoading ? (
          <CardsSkeleton count={6} />
        ) : nearbyQuery.error ? (
          <ErrorState
            message={nearbyQuery.error instanceof ApiError ? nearbyQuery.error.message : "Could not load nearby events."}
            onRetry={() => void nearbyQuery.refetch()}
          />
        ) : (nearbyQuery.data ?? []).length === 0 ? (
          <EmptyState title="No nearby events" description="No offline events were found within this radius. Try a larger radius." />
        ) : (
          <>
            <p className="text-sm text-muted">{nearbyQuery.data?.length} offline or hybrid events within {radius} km</p>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {nearbyQuery.data?.map((event) => (
                <EventCard key={event.id} event={event} />
              ))}
            </div>
          </>
        )
      ) : events.isLoading ? (
        <CardsSkeleton count={6} />
      ) : events.error ? (
        <ErrorState
          message={events.error instanceof ApiError ? events.error.message : "Could not load events."}
          onRetry={() => void events.refetch()}
        />
      ) : (events.data?.items.length ?? 0) === 0 ? (
        <EmptyState
          title="No opportunities found"
          description="Try a different search or clear some filters."
          action={
            <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}>
              Clear filters
            </button>
          }
        />
      ) : (
        <>
          <p className="text-sm text-muted" role="status">
            Showing {(events.data!.page - 1) * events.data!.page_size + 1}–
            {Math.min(events.data!.page * events.data!.page_size, events.data!.total)} of {events.data!.total} opportunities
          </p>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {events.data!.items.map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
          </div>
          {totalPages > 1 && (
            <nav className="flex items-center justify-center gap-2" aria-label="Pagination">
              <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </button>
              <span className="font-mono text-xs text-muted">
                Page {page} of {totalPages}
              </span>
              <button type="button" className="btn btn-secondary btn-sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                Next
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
