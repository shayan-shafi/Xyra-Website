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

/** Outside AIs we can name. Order = how the overview lists ties; "other" last. */
export const AI_APPS = [
  "claude", "chatgpt", "gemini", "cursor", "perplexity", "grok", "copilot", "windsurf", "codex", "mistral", "raycast", "zed",
  "cline", "goose", "hermes", "n8n", "zapier", "make", "poke", "manus", "muse", "instinct", "inspector", "other",
] as const;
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
  /** Outside-AI connections (token created) or, failing that, first MCP use. `app` = classifyAi on every stored signal. */
  aiConnects?: { name: string | null; at: number; app?: AiApp | null }[];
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
  /** What the first connection called itself (token name), so "Other AI" can say what it is. */
  aiName: string | null;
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

// ── Which outside AI a connection is ─────────────────────────────────────────
//
// What the app (xyrav2) stores about each brain connection:
//   agent_tokens.name             personal token: typed by the user ("claude code"
//                                 by default); OAuth app: its self-registered
//                                 client_name, copied at consent
//   agent_tokens.oauth_client_id  → Supabase Auth's OAuth client (auth.admin.oauth):
//                                 client_name, redirect_uris, client_uri
//   agent_tokens.mcp_client_name  MCP initialize clientInfo.name, and the
//   agent_tokens.user_agent       User-Agent, recorded from 2026-12 (api/mcp.ts)
//   agent_events.agent_name, user_facts.source "agent:<name>": copies of the name
// classifyAi tries them most telling first; the first that names a known AI
// wins. Nothing matches → "other", and the UI shows the raw name.

/** Name patterns, checked in order (first match wins), on lowercased text. */
const AI_NAME_RULES: [RegExp, AiApp][] = [
  [/mcp[\s_-]?inspector|^inspector\b/, "inspector"],
  // Before cursor: Grok Bot's OAuth runs on Cursor's connector backend.
  [/grok|\bx\.?ai\b/, "grok"],
  // Before copilot: Cursor's MCP client calls itself "cursor-vscode".
  [/cursor/, "cursor"],
  [/windsurf|codeium/, "windsurf"],
  // Before chatgpt: "OpenAI Codex", "codex-mcp-client".
  [/\bcodex\b/, "codex"],
  [/claude|anthropic/, "claude"],
  [/chatgpt|openai|gpt/, "chatgpt"],
  [/perplexity|\bcomet\b/, "perplexity"],
  [/gemini|\bbard\b|antigravity/, "gemini"],
  [/copilot|visual studio code|\bvs ?code\b|vscode/, "copilot"],
  [/mistral|\ble ?chat\b/, "mistral"],
  [/raycast/, "raycast"],
  [/\bzed\b/, "zed"],
  [/\bcline\b|\broo[\s-]?(code|cline)\b|\bkilo[\s-]?code\b/, "cline"],
  [/\bgoose\b/, "goose"],
  [/hermes|nous ?research/, "hermes"],
  [/\bn8n\b/, "n8n"],
  [/zapier/, "zapier"],
  [/^make\b|make\.com|integromat/, "make"],
  [/\bpoke\b|interaction ?co\b/, "poke"],
  [/\bmanus\b/, "manus"],
  [/\bmuse\b/, "muse"],
  [/instinct/, "instinct"],
  [/google/, "gemini"],
];

/** Redirect / client URI hosts (the host itself or any subdomain). */
const AI_HOST_RULES: [string, AiApp][] = [
  ["claude.ai", "claude"], ["claude.com", "claude"], ["anthropic.com", "claude"],
  ["chatgpt.com", "chatgpt"], ["chat.openai.com", "chatgpt"], ["openai.com", "chatgpt"],
  ["gemini.google.com", "gemini"],
  ["perplexity.ai", "perplexity"],
  ["grok.com", "grok"], ["x.ai", "grok"],
  ["cursor.com", "cursor"], ["cursor.sh", "cursor"],
  ["vscode.dev", "copilot"], ["github.com", "copilot"],
  ["windsurf.com", "windsurf"], ["codeium.com", "windsurf"],
  ["mistral.ai", "mistral"],
  ["raycast.com", "raycast"],
  ["zed.dev", "zed"],
  ["n8n.cloud", "n8n"], ["n8n.io", "n8n"],
  ["zapier.com", "zapier"],
  ["make.com", "make"], ["integromat.com", "make"],
  ["poke.com", "poke"], ["interaction.co", "poke"],
  ["manus.im", "manus"], ["manus.ai", "manus"],
  ["instinct.com", "instinct"],
];
/** Desktop apps that take the OAuth code on their own URL scheme. */
const AI_SCHEMES: Record<string, AiApp> = {
  cursor: "cursor", vscode: "copilot", "vscode-insiders": "copilot", windsurf: "windsurf", raycast: "raycast", zed: "zed", claude: "claude",
};

function ruleFor(s: string): AiApp | null {
  for (const [re, app] of AI_NAME_RULES) if (re.test(s)) return app;
  return null;
}

/** "Claude Desktop", "agent:claude", "ChatGPT (OpenAI)", "cursor-vscode" → claude / chatgpt / cursor / …; unknown → "other". */
export function normalizeAiApp(v: unknown): AiApp | null {
  const s = str(v)?.toLowerCase();
  if (!s) return null;
  return ruleFor(s) ?? "other";
}

/** A redirect or client URI → its AI and host ("claude.ai", "cursor://"). Localhost names no one, except the MCP Inspector's port. */
export function aiFromUri(v: unknown): { app: AiApp | null; host: string | null } {
  const s = str(v);
  if (!s) return { app: null, host: null };
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return { app: null, host: null };
  }
  const scheme = u.protocol.replace(/:$/, "").toLowerCase();
  if (scheme !== "http" && scheme !== "https") return { app: AI_SCHEMES[scheme] ?? null, host: `${scheme}://` };
  const host = u.hostname.toLowerCase();
  if (host === "localhost" || host === "127.0.0.1" || host === "[::1]") {
    return { app: u.port === "6274" ? "inspector" : null, host: `${host}${u.port ? `:${u.port}` : ""}` };
  }
  if (u.pathname.includes("/rest/oauth2-credential/callback")) return { app: "n8n", host };
  for (const [h, app] of AI_HOST_RULES) if (host === h || host.endsWith(`.${h}`)) return { app, host };
  return { app: null, host };
}

/** Everything stored about one brain connection (see above). */
export type AiSignals = {
  /** agent_tokens.name */
  name?: string | null;
  /** The OAuth client's registered client_name. */
  clientName?: string | null;
  redirectUris?: (string | null)[] | null;
  clientUri?: string | null;
  /** agent_tokens.mcp_client_name (MCP initialize clientInfo.name). */
  mcpClient?: string | null;
  userAgent?: string | null;
};
export type AiVia = "mcp client" | "oauth app" | "token name" | "redirect" | "user agent";
export type AiIdentity = {
  app: AiApp;
  /** Which signal named it; null = none did ("other"). */
  via: AiVia | null;
  /** The value that matched; for "other", the most telling raw value there is. */
  evidence: string | null;
  /** The OAuth app's redirect host, if any ("claude.ai", "cursor://", "localhost:33418"). */
  host: string | null;
};

/**
 * Which AI a connection is, from every stored signal, most telling first:
 * what the MCP client said at initialize, the OAuth app's registered name,
 * the token's name, where the OAuth app sends its code, the User-Agent.
 */
export function classifyAi(sig: AiSignals): AiIdentity {
  let host: string | null = null;
  let byHost: { app: AiApp; where: string } | null = null;
  for (const uri of [...(sig.redirectUris ?? []), sig.clientUri]) {
    const r = aiFromUri(uri);
    host ??= r.host;
    if (r.app && !byHost) byHost = { app: r.app, where: r.host ?? String(uri) };
  }
  const named: [AiVia, string | null | undefined][] = [
    ["mcp client", sig.mcpClient],
    ["oauth app", sig.clientName],
    ["token name", sig.name],
  ];
  for (const [via, v] of named) {
    const s = str(v);
    const app = s ? ruleFor(s.toLowerCase()) : null;
    if (app) return { app, via, evidence: s, host };
  }
  if (byHost) return { app: byHost.app, via: "redirect", evidence: byHost.where, host };
  const ua = str(sig.userAgent);
  const uaApp = ua ? ruleFor(ua.toLowerCase()) : null;
  if (ua && uaApp) return { app: uaApp, via: "user agent", evidence: ua, host };
  return { app: "other", via: null, evidence: str(sig.name) ?? str(sig.clientName) ?? str(sig.mcpClient) ?? host ?? ua, host };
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

  let ai: { name: string | null; at: number; app?: AiApp | null } | null = null;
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
    aiApp: pick("first_ai_connected_app", normalizeAiApp(view?.first_ai_connected_app), ai ? ai.app ?? normalizeAiApp(ai.name) ?? "other" : null),
    aiName: str(view?.first_ai_connected_app) ?? str(ai?.name),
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
