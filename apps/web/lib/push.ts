// Browser alert helpers: a service worker shows deadline reminders as system notifications.

const ALERTS_KEY = "hr_browser_alerts";
const SEEN_KEY = "hr_alert_seen";

export function alertsSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window && "serviceWorker" in navigator;
}

export function alertsPermission(): NotificationPermission | "unsupported" {
  if (!alertsSupported()) return "unsupported";
  return Notification.permission;
}

export function alertsEnabled(): boolean {
  try {
    return window.localStorage.getItem(ALERTS_KEY) === "on";
  } catch {
    return false;
  }
}

export function setAlertsEnabled(on: boolean): void {
  try {
    if (on) window.localStorage.setItem(ALERTS_KEY, "on");
    else window.localStorage.removeItem(ALERTS_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export async function registerAlertWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!alertsSupported()) return null;
  try {
    await navigator.serviceWorker.register("/sw.js");
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

export async function requestAlertsPermission(): Promise<NotificationPermission | "unsupported"> {
  if (!alertsSupported()) return "unsupported";
  const permission = await Notification.requestPermission();
  if (permission === "granted") await registerAlertWorker();
  return permission;
}

export async function showBrowserAlert(title: string, body: string, url = "/notifications"): Promise<boolean> {
  if (!alertsSupported() || Notification.permission !== "granted") return false;
  const reg = await registerAlertWorker();
  const options: NotificationOptions = { body, data: { url }, tag: `hackradar-${url}`, renotify: true } as NotificationOptions;
  try {
    if (reg) await reg.showNotification(title, options);
    else new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}

export function seenAlertIds(): string[] {
  try {
    return JSON.parse(window.localStorage.getItem(SEEN_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}

export function rememberAlertIds(ids: string[]): void {
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(ids.slice(0, 80)));
  } catch {
    // Ignore storage errors.
  }
}
