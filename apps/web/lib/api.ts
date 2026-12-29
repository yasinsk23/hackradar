import type {
  CategoryCount,
  DeadlineBuckets,
  EventDetail,
  EventList,
  EventQuery,
  Match,
  NotificationItem,
  Profile,
  Recommendations,
  ReminderItem,
  RegistrationCapabilities,
  RegistrationClickResult,
  StudentSkill,
  Taxonomy,
  TokenResponse,
  User,
} from "./types";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";

const ACCESS_KEY = "hr_access_token";
const REFRESH_KEY = "hr_refresh_token";

export const tokenStore = {
  getAccess(): string | null {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem(ACCESS_KEY);
  },
  getRefresh(): string | null {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem(REFRESH_KEY);
  },
  set(access: string, refresh: string): void {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(ACCESS_KEY, access);
    window.localStorage.setItem(REFRESH_KEY, refresh);
  },
  clear(): void {
    if (typeof window === "undefined") return;
    window.localStorage.removeItem(ACCESS_KEY);
    window.localStorage.removeItem(REFRESH_KEY);
  },
};

export class ApiError extends Error {
  status: number;
  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
  }
}

let refreshPromise: Promise<boolean> | null = null;

async function tryRefresh(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;
  const refresh = tokenStore.getRefresh();
  if (!refresh) return false;
  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refresh }),
      });
      if (!res.ok) {
        tokenStore.clear();
        return false;
      }
      const data = (await res.json()) as TokenResponse;
      tokenStore.set(data.access_token, data.refresh_token);
      return true;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

async function request<T>(path: string, options: RequestInit = {}, retry = true): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  const access = tokenStore.getAccess();
  if (access) headers.Authorization = `Bearer ${access}`;

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...options, headers });
  } catch {
    throw new ApiError(0, "Could not reach the HackRadar API. Is the backend running?");
  }

  if (res.status === 401 && retry && tokenStore.getRefresh()) {
    const ok = await tryRefresh();
    if (ok) return request<T>(path, options, false);
  }

  if (!res.ok) {
    let detail = res.statusText || "Request failed";
    try {
      const data = await res.json();
      if (typeof data.detail === "string") detail = data.detail;
      else if (Array.isArray(data.detail)) {
        detail = data.detail.map((d: { msg?: string }) => d.msg ?? "Invalid value").join("; ");
      }
    } catch {
      // Keep status text.
    }
    throw new ApiError(res.status, detail);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

function jsonBody(body: unknown): RequestInit {
  return { body: JSON.stringify(body) };
}

export const api = {
  auth: {
    register: (payload: { full_name: string; email: string; password: string }) =>
      request<TokenResponse>("/auth/register", { method: "POST", ...jsonBody(payload) }),
    login: (payload: { email: string; password: string }) =>
      request<TokenResponse>("/auth/login", { method: "POST", ...jsonBody(payload) }),
    me: () => request<User>("/auth/me"),
    logout: () => request<{ detail: string }>("/auth/logout", { method: "POST" }),
  },
  meta: {
    taxonomy: () => request<Taxonomy>("/meta/taxonomy"),
  },
  users: {
    profile: () => request<Profile>("/users/profile"),
    updateProfile: (payload: Record<string, unknown>) =>
      request<Profile>("/users/profile", { method: "PUT", ...jsonBody(payload) }),
    skills: () => request<StudentSkill[]>("/users/skills"),
    updateSkills: (skills: Array<{ skill_id?: string; skill_name?: string; proficiency: number }>) =>
      request<StudentSkill[]>("/users/skills", { method: "PUT", ...jsonBody({ skills }) }),
    interests: () =>
      request<{ interests: TaxonomyItemLike[]; custom_interests: string[] }>("/users/interests"),
    updateInterests: (payload: { interest_ids: string[]; custom_interests: string[] }) =>
      request<{ interest_ids: string[]; custom_interests: string[] }>("/users/interests", {
        method: "PUT",
        ...jsonBody(payload),
      }),
    goals: () => request<TaxonomyItemLike[]>("/users/learning-goals"),
    updateGoals: (goal_ids: string[]) =>
      request<TaxonomyItemLike[]>("/users/learning-goals", { method: "PUT", ...jsonBody({ goal_ids }) }),
    preferences: () => request<Profile["preferences"]>("/users/recommendation-preferences"),
    updatePreferences: (payload: Profile["preferences"]) =>
      request<Profile["preferences"]>("/users/recommendation-preferences", { method: "PUT", ...jsonBody(payload) }),
    saved: () => request<import("./types").EventItem[]>("/users/saved-events"),
    save: (eventId: string) =>
      request<{ event_id: string; saved: boolean }>(`/users/saved-events/${eventId}`, { method: "POST" }),
    unsave: (eventId: string) =>
      request<{ event_id: string; saved: boolean }>(`/users/saved-events/${eventId}`, { method: "DELETE" }),
  },
  events: {
    list: (params: EventQuery = {}) =>
      request<EventList>(
        `/events${buildQuery({
          q: params.q,
          event_type: params.event_type,
          format: params.format,
          category: params.category,
          city: params.city,
          state: params.state,
          country: params.country,
          free: params.free,
          level: params.level,
          sort: params.sort,
          page: params.page,
          page_size: params.page_size,
          include_past: params.include_past,
        })}`,
      ),
    recommended: (params: { limit?: number; recommendation_type?: string } = {}) =>
      request<Recommendations>(`/events/recommended${buildQuery(params)}`),
    nearby: (params: { lat: number; lng: number; radius_km?: number; page_size?: number }) =>
      request<import("./types").EventItem[]>(`/events/nearby${buildQuery(params)}`),
    upcoming: (page_size = 12) =>
      request<import("./types").EventItem[]>(`/events/upcoming${buildQuery({ page_size })}`),
    deadlines: () => request<DeadlineBuckets>("/events/deadlines"),
    categories: () => request<CategoryCount[]>("/events/categories"),
    detail: (idOrSlug: string) => request<EventDetail>(`/events/${encodeURIComponent(idOrSlug)}`),
    match: (eventId: string) => request<Match>(`/events/${eventId}/match`),
    feedback: (event_id: string, feedback_type: string) =>
      request<{ detail: string }>("/recommendations/feedback", { method: "POST", ...jsonBody({ event_id, feedback_type }) }),
    report: (eventId: string, reason: string) =>
      request<{ detail: string; report_id: string }>(`/events/${eventId}/report`, {
        method: "POST",
        ...jsonBody({ reason }),
      }),
  },
  registrations: {
    click: (eventId: string) =>
      request<RegistrationClickResult>(`/registrations/${eventId}/click`, { method: "POST", ...jsonBody({}) }),
    capabilities: (eventId: string) =>
      request<RegistrationCapabilities>(`/registrations/${eventId}/capabilities`),
  },
  notifications: {
    list: () => request<NotificationItem[]>("/notifications"),
    markRead: (id: string) =>
      request<NotificationItem>(`/notifications/${id}/read`, { method: "PATCH" }),
    reminders: () => request<ReminderItem[]>("/notifications/reminders"),
    createReminder: (eventId: string) =>
      request<ReminderItem & { reason?: string }>(`/notifications/reminders/${eventId}`, { method: "POST" }),
    removeReminder: (eventId: string) =>
      request<{ event_id: string; reminding: boolean }>(`/notifications/reminders/${eventId}`, { method: "DELETE" }),
  },
  push: {
    publicKey: () => request<{ public_key: string }>("/push/public-key"),
    subscribe: (payload: { endpoint: string; keys: { p256dh: string; auth: string } }) =>
      request<{ id: string; subscribed: boolean }>("/push/subscribe", { method: "POST", ...jsonBody(payload) }),
    unsubscribe: (endpoint: string) =>
      request<{ subscribed: boolean }>("/push/unsubscribe", { method: "POST", ...jsonBody({ endpoint }) }),
    test: () => request<{ sent: number }>("/push/test", { method: "POST" }),
  },
};

interface TaxonomyItemLike {
  id: string;
  name: string;
  category: string | null;
}
