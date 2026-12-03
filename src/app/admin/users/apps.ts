// What each account has connected, for the Users tab: apps (the app's
// connectors: calendars, mail, meeting notes, school, health, bank) and,
// below, outside-AI connections (classified in activation.ts). Pure (type-only
// imports) so `npm test` can load it.
//
// Where the app (xyrav2) keeps them:
//   user_integrations (user_id, provider, status, created_at, last_sync_at):
//     every OAuth / link connector, one row per provider. provider is
//     google_calendar, gmail, google_drive, outlook, notion, granola, wispr,
//     canvas, plaid ("google" on the oldest Google Calendar rows). status is
//     active / needs_reconnect / revoked (since 2026-07).
//   apple_calendar_events (user_id, synced_at): the phone pushes the last two
//     weeks of Apple Calendar; no row in user_integrations.
//   health_days (user_id, day, updated_at): Apple Health, from the phone; no
//     row in user_integrations either.
// Never the tokens: only provider, status and dates are read.

import type { AiApp, AiVia } from "./activation";

export const APP_KEYS = [
  "google_calendar", "gmail", "google_drive", "outlook", "notion", "granola", "wispr", "canvas", "apple_calendar", "apple_health", "plaid", "other",
] as const;
export type AppKey = (typeof APP_KEYS)[number];

export const APP_LABEL: Record<AppKey, string> = {
  google_calendar: "Google Calendar",
  gmail: "Gmail",
  google_drive: "Google Drive",
  outlook: "Outlook",
  notion: "Notion",
  granola: "Granola",
  wispr: "Wispr Flow",
  canvas: "Canvas",
  apple_calendar: "Apple Calendar",
  apple_health: "Apple Health",
  plaid: "Bank (Plaid)",
  other: "Other app",
};
/** For the roster cell, where space is tight. */
export const APP_SHORT: Record<AppKey, string> = {
  google_calendar: "GCal",
  gmail: "Gmail",
  google_drive: "Drive",
  outlook: "Outlook",
  notion: "Notion",
  granola: "Granola",
  wispr: "Wispr",
  canvas: "Canvas",
  apple_calendar: "Apple Cal",
  apple_health: "Health",
  plaid: "Bank",
  other: "Other",
};

export type AppStatus = "active" | "needs_reconnect";

export type AppConnection = {
  app: AppKey;
  /** What the app stored (user_integrations.provider), for "other". */
  provider: string;
  connectedAt: string | null;
  lastSyncAt: string | null;
  status: AppStatus;
};

/** user_integrations.provider → AppKey. Unknown providers are "other" (provider kept raw). */
export function normalizeAppProvider(v: unknown): AppKey {
  const s = typeof v === "string" ? v.trim().toLowerCase().replace(/[\s-]+/g, "_") : "";
  if (s === "google" || s === "google_calendar" || s === "gcal") return "google_calendar";
  if (s === "apple_calendar" || s === "apple_cal") return "apple_calendar";
  if (s === "apple_health" || s === "healthkit") return "apple_health";
  if (s === "wispr_flow") return "wispr";
  if (s === "bank" || s === "bank_account") return "plaid";
  return (APP_KEYS as readonly string[]).includes(s) ? (s as AppKey) : "other";
}

export type IntegrationRow = {
  user_id: string;
  provider: string | null;
  status?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  last_sync_at?: string | null;
};
/** One user's first and latest row in a phone-synced table (apple_calendar_events, health_days). */
export type DeviceSpan = { first: string | null; last: string | null };

const later = (a: string | null | undefined, b: string | null | undefined) => (!a ? b ?? null : !b ? a : a > b ? a : b);
const sooner = (a: string | null | undefined, b: string | null | undefined) => (!a ? b ?? null : !b ? a : a < b ? a : b);

/** Fold timestamped rows into per-user first / last (any order). */
export function spans<T extends { user_id: string }>(rows: T[], first: (r: T) => string | null | undefined, last: (r: T) => string | null | undefined = first): Map<string, DeviceSpan> {
  const out = new Map<string, DeviceSpan>();
  for (const r of rows) {
    const cur = out.get(r.user_id) ?? { first: null, last: null };
    out.set(r.user_id, { first: sooner(cur.first, first(r)), last: later(cur.last, last(r)) });
  }
  return out;
}

/**
 * Everyone's live connected apps, newest-connected first. Revoked rows are
 * left out; needs_reconnect stays (it is still connected, just broken).
 */
export function buildAppConnections(
  integrations: IntegrationRow[],
  appleCalendar: Map<string, DeviceSpan> = new Map(),
  appleHealth: Map<string, DeviceSpan> = new Map(),
): Map<string, AppConnection[]> {
  const out = new Map<string, Map<string, AppConnection>>();
  const put = (user: string, c: AppConnection) => {
    let m = out.get(user);
    if (!m) out.set(user, (m = new Map()));
    const key = c.app === "other" ? `other:${c.provider}` : c.app;
    const prev = m.get(key);
    // Two rows for one app ("google" + "google_calendar"): keep the earliest connect, the latest sync, the healthier status.
    m.set(
      key,
      prev
        ? { ...prev, connectedAt: sooner(prev.connectedAt, c.connectedAt), lastSyncAt: later(prev.lastSyncAt, c.lastSyncAt), status: prev.status === "active" || c.status === "active" ? "active" : "needs_reconnect" }
        : c,
    );
  };
  for (const r of integrations) {
    if (!r.user_id || !r.provider) continue;
    const st = (r.status ?? "active").toLowerCase();
    if (st === "revoked") continue;
    put(r.user_id, {
      app: normalizeAppProvider(r.provider),
      provider: r.provider,
      connectedAt: r.created_at ?? null,
      lastSyncAt: r.last_sync_at ?? null,
      status: st === "needs_reconnect" ? "needs_reconnect" : "active",
    });
  }
  for (const [user, s] of appleCalendar) put(user, { app: "apple_calendar", provider: "apple_calendar", connectedAt: s.first, lastSyncAt: s.last, status: "active" });
  for (const [user, s] of appleHealth) put(user, { app: "apple_health", provider: "apple_health", connectedAt: s.first, lastSyncAt: s.last, status: "active" });
  const done = new Map<string, AppConnection[]>();
  for (const [user, m] of out) done.set(user, [...m.values()].sort((a, b) => (b.connectedAt ?? "").localeCompare(a.connectedAt ?? "")));
  return done;
}

// ── Outside AIs, per connection (agent_tokens + classifyAi in activation.ts) ─

/** One live brain connection (agent_tokens row, not revoked) and which AI it is. */
export type AiConnection = {
  app: AiApp;
  /** agent_tokens.name: typed by the user, or the OAuth app's registered name. */
  name: string;
  via: AiVia | null;
  evidence: string | null;
  /** The OAuth app's redirect host ("claude.ai", "cursor://"), when there is one. */
  host: string | null;
  /** Connected by OAuth (an app's connector settings) rather than a pasted token. */
  oauth: boolean;
  writes: boolean;
  connectedAt: string | null;
  lastUsedAt: string | null;
  /** MCP clientInfo name + version and User-Agent, when the app has recorded them. */
  mcpClient: string | null;
  userAgent: string | null;
};

/** People per AI, and for "Other AI" the raw names behind it (people per name), most first. */
export function aiOverview(people: { aiConnections: AiConnection[] }[]): {
  apps: { app: AiApp; users: number }[];
  otherNames: { name: string; users: number }[];
} {
  const apps = new Map<AiApp, number>();
  const names = new Map<string, { name: string; users: number }>();
  for (const p of people) {
    for (const a of new Set(p.aiConnections.map((c) => c.app))) apps.set(a, (apps.get(a) ?? 0) + 1);
    const raw = new Map<string, string>();
    for (const c of p.aiConnections) {
      if (c.app !== "other") continue;
      const n = (c.name || c.mcpClient || c.host || "").trim() || "(no name)";
      raw.set(n.toLowerCase(), n);
    }
    for (const [k, n] of raw) {
      const cur = names.get(k) ?? { name: n, users: 0 };
      cur.users += 1;
      names.set(k, cur);
    }
  }
  return {
    apps: [...apps.entries()].map(([app, users]) => ({ app, users })).sort((a, b) => b.users - a.users),
    otherNames: [...names.values()].sort((a, b) => b.users - a.users || a.name.localeCompare(b.name)),
  };
}

/** The label to show for a raw agent name ("claude code", "agent:x"): its connection's AI when we know it. */
export function aiForName(name: string, conns: AiConnection[]): AiApp | null {
  const k = name.trim().toLowerCase();
  return conns.find((c) => c.name.trim().toLowerCase() === k)?.app ?? null;
}

/** People per connected app (and how many of them need to reconnect), most first. */
export function appsOverview(people: { apps: AppConnection[] }[]): { app: AppKey; users: number; needsReconnect: number }[] {
  const by = new Map<AppKey, { users: number; needsReconnect: number }>();
  for (const p of people) {
    const seen = new Map<AppKey, boolean>();
    for (const c of p.apps) seen.set(c.app, (seen.get(c.app) ?? false) || c.status === "active");
    for (const [app, ok] of seen) {
      const cur = by.get(app) ?? { users: 0, needsReconnect: 0 };
      cur.users += 1;
      if (!ok) cur.needsReconnect += 1;
      by.set(app, cur);
    }
  }
  return [...by.entries()]
    .map(([app, v]) => ({ app, ...v }))
    .sort((a, b) => b.users - a.users || APP_KEYS.indexOf(a.app) - APP_KEYS.indexOf(b.app));
}
