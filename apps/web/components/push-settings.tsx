"use client";

import { BellRing, Send } from "lucide-react";
import { useEffect, useState } from "react";

import {
  alertsEnabled,
  alertsPermission,
  alertsSupported,
  requestAlertsPermission,
  setAlertsEnabled,
  showBrowserAlert,
} from "@/lib/push";
import { cn } from "@/lib/utils";

/** Turn browser alerts on or off for deadline reminders on this device. */
export function PushSettings() {
  const [supported, setSupported] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!alertsSupported()) {
      setSupported(false);
      return;
    }
    setEnabled(alertsEnabled() && alertsPermission() === "granted");
  }, []);

  async function enable() {
    setMessage(null);
    setBusy(true);
    try {
      const permission = await requestAlertsPermission();
      if (permission !== "granted") {
        setMessage(
          permission === "denied"
            ? "Notifications are blocked. Allow them for this site in your browser settings."
            : "Notifications were not allowed. You can turn them on later.",
        );
        return;
      }
      setAlertsEnabled(true);
      setEnabled(true);
      setMessage("Browser alerts are on. We remind you 24 hours before a saved deadline when HackRadar is open.");
    } finally {
      setBusy(false);
    }
  }

  function disable() {
    setMessage(null);
    setAlertsEnabled(false);
    setEnabled(false);
    setMessage("Browser alerts are off.");
  }

  async function sendTest() {
    setMessage(null);
    setBusy(true);
    try {
      const shown = await showBrowserAlert(
        "HackRadar reminders are on",
        "You will get a browser alert before registration deadlines close.",
      );
      setMessage(shown ? "Test alert sent to this browser." : "Could not show the alert. Check browser notification settings.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card p-5" aria-label="Browser alerts">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className={cn("app-icon h-9 w-9 shrink-0 rounded-2xl", !enabled && "opacity-60")}>
            <BellRing className="h-4 w-4" aria-hidden />
          </span>
          <div>
            <h2 className="section-title">Browser alerts</h2>
            <p className="mt-1 text-sm text-muted">
              {enabled
                ? "On for this browser. Due reminders show as system notifications while HackRadar is open."
                : "Off. Turn on browser alerts to get reminder pop-ups on this device."}
            </p>
            <p className="mt-1 text-xs text-muted">
              Your profile details stay optional. Reminders use only your account and this browser.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {enabled && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void sendTest()} disabled={busy}>
              <Send className="h-3.5 w-3.5" aria-hidden />
              Send test
            </button>
          )}
          {enabled ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={disable} disabled={busy}>
              Turn off
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void enable()}
              disabled={busy || !supported}
            >
              {busy ? "Working…" : "Turn on alerts"}
            </button>
          )}
        </div>
      </div>
      {!supported && (
        <p className="mt-3 text-xs text-warning">
          This browser does not support notifications. In-app alerts still show on this page.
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
