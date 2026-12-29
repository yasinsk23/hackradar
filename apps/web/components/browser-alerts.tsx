"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";

import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { alertsEnabled, alertsPermission, rememberAlertIds, seenAlertIds, showBrowserAlert } from "@/lib/push";

/** Shows unread reminders as browser notifications when alerts are turned on. */
export function BrowserAlerts() {
  const { user } = useAuth();
  const notifications = useQuery({
    queryKey: ["notifications", "alerts"],
    queryFn: api.notifications.list,
    enabled: !!user,
    refetchInterval: 60_000,
  });

  useEffect(() => {
    if (!user || !notifications.data) return;
    if (!alertsEnabled() || alertsPermission() !== "granted") return;
    const seen = new Set(seenAlertIds());
    const fresh = notifications.data.filter((item) => !item.is_read && !seen.has(item.id));
    if (fresh.length === 0) return;
    void (async () => {
      for (const item of fresh.slice(0, 3)) {
        await showBrowserAlert(item.title, item.body, item.event_id ? "/notifications" : "/notifications");
        seen.add(item.id);
      }
      rememberAlertIds([...seen]);
    })();
  }, [user, notifications.data]);

  return null;
}
