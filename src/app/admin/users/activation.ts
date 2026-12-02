// What a new account did first, one record per account, for the Users and
// Retention tabs. Pure (no server imports) so tests can load it.
//
// Source of truth, field by field:
//   1. the app's service-role view public.user_activation_v1 (activationFetch.ts)
//      when it exists and the column is set; columns listed in its
//      derived_fields were inferred by the view, not recorded
//   2. otherwise what this site can already see in the app's tables: row
//      timestamps (boards, items, chat, dumps, memories, notes, reminders),
//      app_opened events and outside-AI (MCP) writes, reads and connections.
// Every value from step 2 lands in `derived`, so the UI can mark it "≈".
// Until the view ships, every account is built from step 2 alone.

export const ACTION_KINDS = ["board", "memory", "note", "chat", "connect", "reminder"] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];

export const TOUR_OUTCOMES = ["completed", "skipped", "timed_out"] as const;
export type TourOutcome = (typeof TOUR_OUTCOMES)[number];

export const AI_APPS = ["claude", "chatgpt", "gemini", "cursor", "other"] as const;
export type AiApp = (typeof AI_APPS)[number];

/** One row of public.user_activation_v1. Everything optional: the view is not live yet. */
export type ActivationViewRow = {
  user_id: string;
  signup_at?: string | null;
  first_action_at?: string | null;
  first_ai_connected_at?: string | null;
  last_seen_at?: string | null;
  signup_method?: string | null;
  platform?: string | null;
  src?: string | null;
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  utm_content?: string | null;
  ft_source?: string | null;
  ft_medium?: string | null;
  ft_campaign?: string | null;
  ft_content?: string | null;
  ft_ref?: string | null;
  ft_landing?: string | null;
  ft_at?: string | null;
  ft_vid?: string | null;
  lt_ref?: string | null;
  signup_code?: string | null;
  tour_outcome?: string | null;
  tour_last_step?: string | null;
  first_action_kind?: string | null;
  first_action_source?: string | null;
  first_ai_connected_app?: string | null;
  via_handoff?: boolean | null;
  activated?: boolean | null;
  returned_d1?: boolean | null;
  returned_d7?: boolean | null;
  invited_by?: string | null;
  time_to_first_action_s?: number | null;
  boards_7d?: number | null;
  memories_7d?: number | null;
  active_days_7d?: number | null;
  derived_fields?: string[] | null;
};

/** What the admin can already see for one account, from row timestamps (epoch ms). */
export type ActivityTrail = {
  signupAt: string;
  /** Earliest timestamp per kind of first action. */
  firsts: Partial<Record<ActionKind, number | null | undefined>>;
  /** Every moment of activity: creations, app opens, outside-AI reads and writes. Any order. */
  activity: number[];
  /** Outside-AI connections (token created) or, failing that, first MCP use. */
  aiConnects?: { name: string | null; at: number }[];
  boards?: number[];
  memories?: number[];
  /** The tab's own "activated" rule, if it has one; else any first action counts. */
  activated?: boolean;
  meta?: Record<string, unknown> | null;
  provider?: string | null;
  handoff?: boolean;
  /** "phone" / "web" guessed from app opens, used only when nothing recorded it. */
  platformHint?: string | null;
};

export type Activation = {
  /** A user_activation_v1 row exists for this account. */
  tracked: boolean;
  signupAt: string;
  method: string | null;
  platform: string | null;
  handoff: boolean;
  signupCode: string | null;
  invitedBy: string | null;
  tour: TourOutcome | null;
  tourStep: string | null;
  firstKind: ActionKind | null;
  firstAt: string | null;
  firstSecs: number | null;
  firstSource: string | null;
  aiApp: AiApp | null;
  aiAt: string | null;
  activated: boolean;
  /** Came back the next day (hours 24–48). null = not 48h old yet. */
  backD1: boolean | null;
  /** Came back in week 2 (days 7–13). null = not 14 days old yet. */
  backD7: boolean | null;
  /** Active on day 1…7 of their life. null = that day hasn't happened yet. */
  days7: (boolean | null)[];
  activeDays7: number;
  boards7: number;
  memories7: number;
  lastSeenAt: string | null;
  /** View column names whose value here was inferred, not recorded. */
  derived: string[];
};

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

export function normalizeTour(v: unknown): TourOutcome | null {
  const s = str(v)?.toLowerCase();
  if (!s) return null;
  if (s.includes("skip")) return "skipped";
  if (s.includes("time") || s.includes("expire") || s.includes("abandon")) return "timed_out";
  if (s.includes("complete") || s.includes("finish") || s === "done") return "completed";
  return null;
}

export function normalizeKind(v: unknown): ActionKind | null {
  const s = str(v)?.toLowerCase();
  return s && (ACTION_KINDS as readonly string[]).includes(s) ? (s as ActionKind) : null;
}

/** "Claude Desktop", "agent:claude", "ChatGPT (OpenAI)" → claude / chatgpt / … */
export function normalizeAiApp(v: unknown): AiApp | null {
  const s = str(v)?.toLowerCase();
  if (!s) return null;
  if (s.includes("claude") || s.includes("anthropic")) return "claude";
  if (s.includes("chatgpt") || s.includes("openai") || s.includes("gpt")) return "chatgpt";
  if (s.includes("gemini") || s.includes("google")) return "gemini";
  if (s.includes("cursor")) return "cursor";
  return "other";
}

/** "phone" | "web" from whatever the app stored at signup. */
export function normalizePlatform(v: unknown): string | null {
  const s = str(v)?.toLowerCase();
  if (!s) return null;
  if (/ios|iphone|ipad|android|mobile|phone|native|expo/.test(s)) return "phone";
  if (/web|desktop|laptop|browser|mac|windows/.test(s)) return "web";
  return s;
}

/** The app writes user_metadata.firstrun_outcome when the first-run tour ends. */
export function tourFromMeta(meta: Record<string, unknown> | null | undefined): TourOutcome | null {
  return normalizeTour(meta?.firstrun_outcome);
}

function platformFromMeta(meta: Record<string, unknown> | null | undefined): string | null {
  if (!meta) return null;
  const attr = (meta.signup_attribution && typeof meta.signup_attribution === "object" ? meta.signup_attribution : {}) as Record<string, unknown>;
  return normalizePlatform(attr.platform ?? meta.signup_platform ?? meta.platform);
}

const anyIn = (ts: number[], from: number, to: number) => ts.some((t) => t >= from && t < to);
const iso = (ms: number | null) => (ms == null ? null : new Date(ms).toISOString());

export function buildActivation(view: ActivationViewRow | null | undefined, trail: ActivityTrail, now: number): Activation {
  const derived = new Set<string>((view?.derived_fields ?? []).filter((f): f is string => typeof f === "string"));
  // View first; a missing view value falls back to the rows and is marked derived.
  function pick<T>(field: string, recorded: T | null | undefined, inferred: T | null | undefined): T | null {
    if (recorded != null) return recorded;
    if (inferred != null) {
      derived.add(field);
      return inferred;
    }
    return null;
  }

  const t0 = new Date(trail.signupAt).getTime();
  const ageH = (now - t0) / HOUR;
  const activity = trail.activity;

  // Earliest first action across kinds; ties go to the order of ACTION_KINDS.
  let fKind: ActionKind | null = null;
  let fAt: number | null = null;
  for (const k of ACTION_KINDS) {
    const t = trail.firsts[k];
    if (t != null && Number.isFinite(t) && (fAt === null || t < fAt)) {
      fKind = k;
      fAt = t;
    }
  }

  let ai: { name: string | null; at: number } | null = null;
  for (const c of trail.aiConnects ?? []) if (!ai || c.at < ai.at) ai = c;

  const firstKind = pick("first_action_kind", normalizeKind(view?.first_action_kind), fKind);
  const firstAt = pick("first_action_at", str(view?.first_action_at), iso(fAt));
  let firstSecs: number | null = view?.time_to_first_action_s ?? null;
  if (firstSecs == null && firstAt) {
    firstSecs = Math.max(0, (new Date(firstAt).getTime() - t0) / 1000);
    if (derived.has("first_action_at")) derived.add("time_to_first_action_s");
  }

  const days7 = Array.from({ length: 7 }, (_, d) => (ageH < d * 24 ? null : anyIn(activity, t0 + d * DAY, t0 + (d + 1) * DAY)));
  const in7 = (ts: number[] | undefined) => (ts ?? []).filter((t) => t >= t0 && t < t0 + 7 * DAY).length;

  const backD1 = ageH < 48 ? null : pick("returned_d1", view?.returned_d1, anyIn(activity, t0 + DAY, t0 + 2 * DAY));
  const backD7 = ageH < 14 * 24 ? null : pick("returned_d7", view?.returned_d7, anyIn(activity, t0 + 7 * DAY, t0 + 14 * DAY));

  const lastActivity = activity.length ? Math.max(...activity) : null;

  // Platform: recorded by the view or at signup; app opens are only a guess.
  const recordedPlatform = normalizePlatform(view?.platform) ?? platformFromMeta(trail.meta);
  const platform = pick("platform", recordedPlatform, trail.platformHint ?? null);

  return {
    tracked: !!view,
    signupAt: trail.signupAt,
    method: str(view?.signup_method) ?? trail.provider ?? null,
    platform,
    handoff: view?.via_handoff ?? trail.handoff ?? false,
    signupCode: str(view?.signup_code) ?? str(trail.meta?.invite_code),
    invitedBy: str(view?.invited_by),
    // firstrun_outcome is recorded by the app, so it is not "derived".
    tour: normalizeTour(view?.tour_outcome) ?? tourFromMeta(trail.meta),
    tourStep: str(view?.tour_last_step),
    firstKind,
    firstAt,
    firstSecs,
    firstSource: str(view?.first_action_source),
    aiApp: pick("first_ai_connected_app", normalizeAiApp(view?.first_ai_connected_app), ai ? normalizeAiApp(ai.name) ?? "other" : null),
    aiAt: pick("first_ai_connected_at", str(view?.first_ai_connected_at), ai ? iso(ai.at) : null),
    activated: pick("activated", view?.activated, trail.activated ?? fAt !== null) ?? false,
    backD1,
    backD7,
    days7,
    activeDays7: pick("active_days_7d", view?.active_days_7d, days7.filter(Boolean).length) ?? 0,
    boards7: pick("boards_7d", view?.boards_7d, in7(trail.boards)) ?? 0,
    memories7: pick("memories_7d", view?.memories_7d, in7(trail.memories)) ?? 0,
    lastSeenAt: pick("last_seen_at", str(view?.last_seen_at), iso(lastActivity)),
    derived: [...derived].sort(),
  };
}

/** Earliest of a list of timestamps (ms), or null. */
export const earliest = (...lists: (number[] | undefined)[]): number | null => {
  let best: number | null = null;
  for (const l of lists) for (const t of l ?? []) if (best === null || t < best) best = t;
  return best;
};

/** Short wait: "45s", "12m", "5h", "3d". For time to first action. */
export function fmtWait(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds)) return "—";
  const s = Math.max(0, seconds);
  if (s < 60) return `${Math.round(s)}s`;
  if (s < 90 * 60) return `${Math.round(s / 60)}m`;
  if (s < 48 * 3600) return `${Math.round(s / 3600)}h`;
  return `${Math.round(s / 86400)}d`;
}
