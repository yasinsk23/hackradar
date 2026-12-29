"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellRing, Check } from "lucide-react";
import Link from "next/link";

import { EmptyState, ErrorState } from "@/components/empty-state";
import { PushSettings } from "@/components/push-settings";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export default function NotificationsPage() {
  const { user, loading } = useAuth();
  const queryClient = useQueryClient();
  const notifications = useQuery({ queryKey: ["notifications"], queryFn: api.notifications.list, enabled: !!user });
  const reminders = useQuery({ queryKey: ["reminders"], queryFn: api.notifications.reminders, enabled: !!user });

  async function markRead(id: string) {
    await api.notifications.markRead(id);
    await queryClient.invalidateQueries({ queryKey: ["notifications"] });
  }

  async function removeReminder(eventId: string) {
    await api.notifications.removeReminder(eventId);
    await queryClient.invalidateQueries({ queryKey: ["reminders"] });
  }

  if (loading) return <div className="card h-40 animate-pulse bg-surface-2/60" aria-hidden />;

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-secondary">Notifications</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight sm:text-3xl">Your alerts</h1>
        </div>
        <EmptyState
          title="Log in to get reminders"
          description="Deadline reminders need an account. Log in, then turn on browser push for the hackathons you care about."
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
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-secondary">Notifications</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight sm:text-3xl">Your alerts</h1>
        <p className="mt-1.5 text-sm text-muted">Deadline reminders, new matching events and listing updates.</p>
      </div>

      <PushSettings />

      <section className="card p-5" aria-label="Upcoming reminders">
        <h2 className="section-title flex items-center gap-2">
          <BellRing className="h-4 w-4 text-primary" aria-hidden />
          Your reminders
        </h2>
        {reminders.isLoading ? (
          <div className="mt-3 h-10 animate-pulse rounded-xl bg-surface-2/60" aria-hidden />
        ) : (reminders.data?.length ?? 0) === 0 ? (
          <p className="mt-2 text-sm text-muted">
            No reminders yet. Open any hackathon and press <span className="text-fg">Remind me</span> to get a push 24
            hours before its deadline.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {reminders.data!.map((reminder) => (
              <li key={reminder.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-2/40 px-3 py-2.5 text-sm">
                <span>
                  <span className="font-medium">Event reminder</span>{" "}
                  <span className="text-muted">
                    · {reminder.sent_at ? "Sent" : "Scheduled"} {formatDateTime(reminder.sent_at ?? reminder.remind_at)}
                  </span>
                </span>
                {!reminder.sent_at && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void removeReminder(reminder.event_id)}>
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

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
