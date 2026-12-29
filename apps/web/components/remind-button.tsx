"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

/** Toggle a deadline reminder for one event. Log in is only asked when used. */
export function RemindButton({ eventId, compact = false }: { eventId: string; compact?: boolean }) {
  const { user } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const reminders = useQuery({
    queryKey: ["reminders"],
    queryFn: api.notifications.reminders,
    enabled: !!user,
  });
  const active = reminders.data?.some((r) => r.event_id === eventId) ?? false;

  async function toggle() {
    if (!user) {
      router.push("/login");
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      if (active) {
        await api.notifications.removeReminder(eventId);
        setMessage("Reminder removed.");
      } else {
        const row = await api.notifications.createReminder(eventId);
        const when = new Date(row.remind_at);
        setMessage(`Reminder set for ${when.toLocaleString()}.`);
      }
      await queryClient.invalidateQueries({ queryKey: ["reminders"] });
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Could not update the reminder.");
    } finally {
      setBusy(false);
    }
  }

  const label = active ? "Reminder on" : "Remind me";

  return (
    <div className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={() => void toggle()}
        disabled={busy}
        aria-pressed={active}
        aria-label={active ? "Turn off reminder" : "Remind me about this event"}
        title={active ? "Reminder on" : "Remind me before the deadline"}
        className={cn(
          "glass inline-flex items-center justify-center gap-1.5 rounded-full p-2 text-xs font-medium transition-all duration-300 hover:scale-105 hover:border-primary/60 active:scale-95",
          active ? "text-primary" : "text-muted hover:text-fg",
        )}
      >
        <BellRing className={cn("h-4 w-4", active && "fill-current")} aria-hidden />
        {!compact && <span className="pr-1">{label}</span>}
      </button>
      {message && (
        <span className="text-xs text-muted" role="status">
          {message}
        </span>
      )}
    </div>
  );
}
