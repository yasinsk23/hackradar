"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Bookmark } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

interface SaveButtonProps {
  eventId: string;
  initialSaved: boolean;
  compact?: boolean;
}

export function SaveButton({ eventId, initialSaved, compact = false }: SaveButtonProps) {
  const { user } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(initialSaved);
  const [busy, setBusy] = useState(false);

  async function toggle(event: React.MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (!user) {
      router.push("/login");
      return;
    }
    setBusy(true);
    const next = !saved;
    setSaved(next);
    try {
      if (next) await api.users.save(eventId);
      else await api.users.unsave(eventId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["saved"] }),
        queryClient.invalidateQueries({ queryKey: ["recommended"] }),
        queryClient.invalidateQueries({ queryKey: ["events"] }),
        queryClient.invalidateQueries({ queryKey: ["event", eventId] }),
      ]);
    } catch (err) {
      setSaved(!next);
      if (err instanceof ApiError && err.status === 401) router.push("/login");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      aria-pressed={saved}
      aria-label={saved ? "Remove from saved events" : "Save event"}
      title={saved ? "Saved" : "Save event"}
      className={cn(
        "glass inline-flex items-center justify-center rounded-full p-2 transition-all hover:scale-105 hover:border-primary/60 active:scale-95",
        saved ? "text-primary" : "text-muted hover:text-fg",
      )}
    >
      <Bookmark className={cn("h-4 w-4", saved && "fill-current")} aria-hidden />
      {!compact && <span className="sr-only">{saved ? "Saved" : "Save"}</span>}
    </button>
  );
}
