"use client";

import { useQueryClient } from "@tanstack/react-query";
import { BellRing, Send } from "lucide-react";
import { useEffect, useState } from "react";

import { api, ApiError } from "@/lib/api";
import {
  currentPushSubscription,
  pushPermission,
  pushSubscriptionPayload,
  pushSupported,
  subscribePush,
} from "@/lib/push";
import { cn } from "@/lib/utils";

/** Turn browser push reminders on or off for the signed-in student. */
export function PushSettings() {
  const queryClient = useQueryClient();
  const [supported, setSupported] = useState(true);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!pushSupported()) {
      setSupported(false);
      return;
    }
    let active = true;
    void currentPushSubscription().then((sub) => {
      if (active) setSubscribed(Boolean(sub) && pushPermission() === "granted");
    });
    return () => {
      active = false;
    };
  }, []);

  async function enable() {
    setMessage(null);
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setMessage(
          permission === "denied"
            ? "Notifications are blocked. Allow them for this site in your browser settings."
            : "Notifications were not allowed. You can turn them on later.",
        );
        return;
      }
      const { public_key } = await api.push.publicKey();
      const sub = await subscribePush(public_key);
      if (!sub) {
        setMessage("This browser could not subscribe to reminders.");
        return;
      }
      await api.push.subscribe(pushSubscriptionPayload(sub));
      setSubscribed(true);
      setMessage("Browser reminders are on. We will remind you 24 hours before a saved deadline.");
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Could not turn on browser reminders.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setMessage(null);
    setBusy(true);
    try {
      const sub = await currentPushSubscription();
      if (sub) {
        await api.push.unsubscribe(sub.endpoint).catch(() => undefined);
        await sub.unsubscribe().catch(() => undefined);
      }
      setSubscribed(false);
      setMessage("Browser reminders are off.");
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    setMessage(null);
    setBusy(true);
    try {
      const result = await api.push.test();
      setMessage(`Test reminder sent to ${result.sent} browser${result.sent === 1 ? "" : "s"}.`);
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Could not send the test reminder.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card p-5" aria-label="Browser reminders">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className={cn("app-icon h-9 w-9 shrink-0 rounded-2xl", !subscribed && "opacity-60")}>
            <BellRing className="h-4 w-4" aria-hidden />
          </span>
          <div>
            <h2 className="section-title">Browser reminders</h2>
            <p className="mt-1 text-sm text-muted">
              {subscribed
                ? "On for this browser. Reminders arrive even when HackRadar is closed."
                : "Off. Turn on push notifications to get deadline reminders on this device."}
            </p>
            <p className="mt-1 text-xs text-muted">
              Your profile details stay optional. Reminders use only your account and this browser.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {subscribed && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void sendTest()} disabled={busy}>
              <Send className="h-3.5 w-3.5" aria-hidden />
              Send test
            </button>
          )}
          {subscribed ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void disable()} disabled={busy}>
              Turn off
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void enable()}
              disabled={busy || !supported}
            >
              {busy ? "Working…" : "Turn on reminders"}
            </button>
          )}
        </div>
      </div>
      {!supported && (
        <p className="mt-3 text-xs text-warning">
          This browser does not support push notifications. In-app alerts still show on this page.
        </p>
      )}
      {message && (
        <p className="mt-3 text-xs text-secondary" role="status">
          {message}
        </p>
      )}
    </section>
  );
}
