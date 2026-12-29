"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Check } from "lucide-react";
import Link from "next/link";

import { EmptyState, ErrorState } from "@/components/empty-state";
import { api, ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export default function NotificationsPage() {
  const queryClient = useQueryClient();
  const notifications = useQuery({ queryKey: ["notifications"], queryFn: api.notifications.list });

  async function markRead(id: string) {
    await api.notifications.markRead(id);
    await queryClient.invalidateQueries({ queryKey: ["notifications"] });
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-secondary">Notifications</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight sm:text-3xl">Your alerts</h1>
        <p className="mt-1.5 text-sm text-muted">Deadline reminders, new matching events and listing updates.</p>
      </div>

      {notifications.isLoading && <div className="card h-40 animate-pulse bg-surface-2/60" aria-hidden />}
      {notifications.error && (
        <ErrorState
          message={notifications.error instanceof ApiError ? notifications.error.message : "Could not load notifications."}
          onRetry={() => void notifications.refetch()}
        />
      )}
      {notifications.data && notifications.data.length === 0 && (
        <EmptyState title="No notifications yet" description="When an event you may like is found or a deadline is near, it will show up here." />
      )}
      {notifications.data && notifications.data.length > 0 && (
        <ul className="space-y-3">
          {notifications.data.map((item) => (
            <li key={item.id} className={cn("card flex items-start gap-3 p-4", !item.is_read && "border-primary/40")}>
              <span className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", item.is_read ? "bg-surface-2 text-muted" : "bg-primary/15 text-primary")}>
                <Bell className="h-4 w-4" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{item.title}</p>
                  {!item.is_read && <span className="badge bg-primary/15 text-primary">New</span>}
                </div>
                <p className="mt-1 text-sm text-muted">{item.body}</p>
                <p className="mt-1.5 text-xs text-muted">{formatDateTime(item.sent_at ?? item.created_at)}</p>
                {item.event_id && (
                  <Link href={`/explore`} className="link mt-1 inline-block text-xs">
                    Find the event in Explore
                  </Link>
                )}
              </div>
              {!item.is_read && (
                <button type="button" className="btn btn-ghost btn-sm shrink-0" onClick={() => void markRead(item.id)}>
                  <Check className="h-3.5 w-3.5" aria-hidden />
                  Mark read
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
