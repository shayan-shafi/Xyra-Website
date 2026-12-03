import { Laptop, Smartphone } from "lucide-react";
import {
  Approx,
  DayStrip,
  DotLabel,
  Pill,
  SourceBadge,
  SplitBar,
  SPLIT_NONE,
  Timeline,
  count,
  fmtAgo,
  fmtDate,
  fmtDateTime,
  type TimelineStep,
  type Tone,
} from "../_ui";
import type { Plan, UseMode, UserStatus } from "./data";
import { fmtWait, type ActionKind, type Activation, type AiApp, type AiVia, type TourOutcome } from "./activation";
import { APP_LABEL, APP_SHORT, type AiConnection, type AppConnection, type AppKey } from "./apps";
import { AREA_LABEL, WRITER_LABEL, topAreas, type AreaKey, type Usage, type Writer } from "./usage";

// The Users / Retention vocabulary (labels, colours, status meta) and the
// cells built on it. No hooks, so they render in server and client components
// alike. The generic pieces (DayStrip, HourStrip, SplitBar, Timeline, Approx,
// Chip) live in the kit.

export const KIND_LABEL: Record<ActionKind, string> = {
  board: "Board",
  memory: "Memory",
  note: "Note",
  chat: "Chat",
  connect: "Connected AI",
  reminder: "Reminder",
};
export const KIND_LONG: Record<ActionKind, string> = {
  board: "Made a board",
  memory: "Saved a memory",
  note: "Wrote a note",
  chat: "Chatted with Xyra",
  connect: "Connected an AI",
  reminder: "Set a reminder",
};
export const AI_LABEL: Record<AiApp, string> = {
  claude: "Claude",
  chatgpt: "ChatGPT",
  gemini: "Gemini",
  cursor: "Cursor",
  perplexity: "Perplexity",
  grok: "Grok",
  copilot: "VS Code / Copilot",
  windsurf: "Windsurf",
  codex: "Codex",
  mistral: "Le Chat",
  raycast: "Raycast",
  zed: "Zed",
  cline: "Cline / Roo",
  goose: "Goose",
  hermes: "Hermes",
  n8n: "n8n",
  zapier: "Zapier",
  make: "Make",
  poke: "Poke",
  manus: "Manus",
  muse: "Muse",
  instinct: "Instinct",
  inspector: "MCP Inspector",
  other: "Other AI",
};
export const TOUR_META: Record<TourOutcome, { label: string; tone: "good" | "warn" | "neutral"; color: string }> = {
  completed: { label: "Finished", tone: "good", color: "rgb(var(--ui-accent))" },
  skipped: { label: "Skipped", tone: "warn", color: "rgb(var(--ui-series-4))" },
  timed_out: { label: "Timed out", tone: "neutral", color: "rgb(var(--ui-series-other))" },
};
export const KIND_COLOR: Record<ActionKind, string> = {
  board: "rgb(var(--ui-series-1))",
  memory: "rgb(var(--ui-series-3))",
  chat: "rgb(var(--ui-series-6))",
  note: "rgb(var(--ui-series-5))",
  reminder: "rgb(var(--ui-series-4))",
  connect: "rgb(var(--ui-series-2))",
};
// Six series colours for 20+ AIs: the big four keep theirs, the rest reuse a
// slot (the label always says which).
const S = (n: number | "other") => `rgb(var(--ui-series-${n}))`;
export const AI_COLOR: Record<AiApp, string> = {
  claude: S(2),
  chatgpt: S(3),
  gemini: S(1),
  cursor: S(6),
  perplexity: S(5),
  grok: S(4),
  copilot: S(1),
  windsurf: S(5),
  codex: S(3),
  mistral: S(4),
  raycast: S(6),
  zed: S(2),
  cline: S(5),
  goose: S(4),
  hermes: S(6),
  n8n: S(1),
  zapier: S(4),
  make: S(2),
  poke: S(6),
  manus: S(5),
  muse: S(2),
  instinct: S(1),
  inspector: S("other"),
  other: S("other"),
};
export const APP_COLOR: Record<AppKey, string> = {
  google_calendar: S(1),
  gmail: S(4),
  google_drive: S(3),
  outlook: S(1),
  notion: S("other"),
  granola: S(3),
  wispr: S(6),
  canvas: S(4),
  apple_calendar: S(2),
  apple_health: S(5),
  plaid: S(6),
  other: S("other"),
};
/** "Other AI · hermes-agent": an unrecognised AI says what it called itself. */
export const aiName = (app: AiApp, raw: string | null | undefined) => (app === "other" && raw?.trim() ? `${AI_LABEL.other} · ${raw.trim()}` : AI_LABEL[app]);
export const NONE_COLOR = SPLIT_NONE;

// Roster vocabulary (here, not in Roster.tsx, so server components can read it).
export const STATUS_META: Record<UserStatus, { label: string; hint: string; tone: Tone }> = {
  active: { label: "Active", hint: "used it in the last 7 days", tone: "good" },
  cooling: { label: "Cooling", hint: "8–30 days since last activity", tone: "warn" },
  dormant: { label: "Dormant", hint: "30+ days since last activity", tone: "bad" },
  idle: { label: "Never used", hint: "has an account, created nothing yet", tone: "neutral" },
  invited: { label: "Invited", hint: "invited, no account yet", tone: "accent" },
  waitlist: { label: "Waitlist", hint: "on the old waitlist, no account", tone: "neutral" },
};
export const PLAN_META: Record<Plan, { label: string; tone: Tone | null }> = {
  paying: { label: "Paying", tone: "good" },
  canceling: { label: "Canceling", tone: "warn" },
  trial: { label: "Trial", tone: "accent" },
  comped: { label: "Comped", tone: "neutral" },
  lapsed: { label: "Lapsed", tone: "bad" },
  free: { label: "Free", tone: null },
};
// Who does the adding (last 30 days): the person, in the xyra app, or an
// outside AI (Claude, ChatGPT…) connected to their brain over MCP.
export const MODE_LABEL: Record<UseMode, string> = { app: "Adds by hand", both: "By hand + their AI", ai: "Only their AI adds", none: "Not used" };
export const MODE_HINT =
  "Last 30 days. Adds by hand = they add things themselves in xyra (web or phone). Only their AI adds = an outside AI (Claude, ChatGPT…) connected to their brain does all the saving for them. By hand + their AI = they do both. Each person is in one group only.";

/**
 * Mark a value "≈" only when the app's view is live for this person and says
 * (or we filled) that one field by inference. Before the view ships everything
 * is inferred, and the section says so once instead of on every cell.
 */
export const inferred = (act: Activation | null | undefined, field: string) => !!act?.tracked && act.derived.includes(field);

/** Source string ("reddit", "search · google", "unknown · invite code") → badge. */
export function Source({ source }: { source: string | null }) {
  return <SourceBadge source={source ?? "unknown"} />;
}

export function Platform({ act }: { act: Activation | null }) {
  const p = act?.platform;
  if (!p) return <span className="text-ui-muted">—</span>;
  const Icon = p === "phone" ? Smartphone : p === "web" ? Laptop : null;
  return (
    <Approx on={inferred(act, "platform")}>
      <span className="inline-flex items-center gap-1 text-ui-fg-2">
        {Icon && <Icon size={13} aria-hidden="true" />}
        {p === "phone" ? "Phone" : p === "web" ? "Web" : p}
      </span>
    </Approx>
  );
}

export function TourCell({ act }: { act: Activation | null }) {
  if (!act?.tour) return <span className="text-ui-muted" title="Not recorded">—</span>;
  const m = TOUR_META[act.tour];
  return <Pill tone={m.tone}>{m.label}</Pill>;
}

/**
 * `did` = what the activity counts show ("made a board"), for accounts with no
 * tracked or inferred first action: older accounts have only the backfill.
 */
export function FirstActionCell({ act, ageHours, did }: { act: Activation | null; ageHours?: number; did?: string | null }) {
  if (!act) return <span className="text-ui-muted">—</span>;
  if (!act.firstKind) {
    if (did)
      return (
        <Approx on title="From their activity counts: no first action was recorded">
          <span className="whitespace-nowrap text-ui-fg-2">{did[0].toUpperCase() + did.slice(1)}</span>
        </Approx>
      );
    return <span className={(ageHours ?? 99) >= 24 ? "text-ui-warn" : "text-ui-muted"}>Nothing yet</span>;
  }
  return (
    <Approx on={inferred(act, "first_action_kind")}>
      <span className="whitespace-nowrap">
        {KIND_LABEL[act.firstKind]}
        <span className="ui-num text-ui-muted"> · {fmtWait(act.firstSecs)}</span>
      </span>
    </Approx>
  );
}

export function AiCell({ act }: { act: Activation | null }) {
  if (!act?.aiApp) return <span className="text-ui-muted">—</span>;
  return (
    <Approx on={inferred(act, "first_ai_connected_app")}>
      <span title={act.aiName ? `Connected as “${act.aiName}”` : undefined}>
        <DotLabel color={AI_COLOR[act.aiApp]}>{act.aiApp === "other" && act.aiName ? aiName(act.aiApp, act.aiName) : AI_LABEL[act.aiApp]}</DotLabel>
      </span>
    </Approx>
  );
}

const VIA_LABEL: Record<AiVia, string> = {
  "mcp client": "what the app said when it connected",
  "oauth app": "the name the app registered",
  "token name": "the connection's name",
  redirect: "where the app's sign-in returns",
  "user agent": "the app's user agent",
};

/** Hover text for one AI connection: every raw signal, so an "Other AI" can be looked up. */
export function aiConnTitle(c: AiConnection): string {
  return [
    `Name: ${c.name || "(none)"}`,
    c.via ? `Known from ${VIA_LABEL[c.via]}${c.evidence && c.evidence !== c.name ? `: ${c.evidence}` : ""}` : "Not recognised",
    c.oauth ? `OAuth app${c.host ? ` · returns to ${c.host}` : ""}` : "Personal token",
    c.mcpClient ? `MCP client: ${c.mcpClient}` : null,
    c.userAgent ? `User agent: ${c.userAgent}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Roster cell: connected AIs and apps, compact; hover for the full list. */
export function ConnectedCell({ ais, apps }: { ais: AiConnection[]; apps: AppConnection[] }) {
  if (!ais.length && !apps.length) return <span className="text-ui-muted">—</span>;
  const aiKinds = [...new Map(ais.map((c) => [c.app === "other" ? `other:${c.name}` : c.app, c])).values()];
  const title = [
    ...ais.map((c) => `${aiName(c.app, c.name)} · connected ${fmtDate(c.connectedAt)}${c.lastUsedAt ? ` · last used ${fmtDate(c.lastUsedAt)}` : ""}`),
    ...apps.map((a) => `${a.app === "other" ? a.provider : APP_LABEL[a.app]} · connected ${fmtDate(a.connectedAt)}${a.lastSyncAt ? ` · last sync ${fmtDate(a.lastSyncAt)}` : ""}${a.status === "needs_reconnect" ? " · needs reconnect" : ""}`),
  ].join("\n");
  const shown = aiKinds.slice(0, 2);
  const appShown = apps.slice(0, Math.max(0, 3 - shown.length));
  const more = aiKinds.length - shown.length + apps.length - appShown.length;
  return (
    <span className="flex max-w-[150px] flex-col gap-0.5 whitespace-nowrap text-[12px]" title={title}>
      {shown.map((c) => (
        <DotLabel key={`${c.app}:${c.name}`} color={AI_COLOR[c.app]} className="truncate">
          {c.app === "other" ? c.name || AI_LABEL.other : AI_LABEL[c.app]}
        </DotLabel>
      ))}
      {appShown.length > 0 && (
        <span className="truncate text-ui-fg-2">
          {appShown.map((a) => (a.app === "other" ? a.provider : APP_SHORT[a.app])).join(" · ")}
          {apps.some((a) => a.status === "needs_reconnect") && <span className="text-ui-warn"> !</span>}
        </span>
      )}
      {more > 0 && <span className="ui-num text-ui-muted">+{more} more</span>}
    </span>
  );
}

/** Drawer: every AI connection and connected app, with dates and the raw names behind "Other". */
export function ConnectionsDetail({ ais, apps, now }: { ais: AiConnection[]; apps: AppConnection[]; now: number }) {
  return (
    <div className="flex flex-col gap-3 rounded-md bg-ui-sunken px-3 py-2.5 text-[12px]">
      <div>
        <p className="mb-1 text-[13px] font-medium text-ui-fg-2">AIs connected</p>
        {ais.length === 0 ? (
          <p className="text-ui-muted">None</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {ais.map((c, i) => (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3" title={aiConnTitle(c)}>
                <span className="min-w-0">
                  <DotLabel color={AI_COLOR[c.app]}>{AI_LABEL[c.app]}</DotLabel>
                  {c.name && c.name.toLowerCase() !== AI_LABEL[c.app].toLowerCase() && <span className="ml-1.5 font-mono text-[11px] text-ui-muted">“{c.name}”</span>}
                  <span className="ml-1.5 text-ui-muted">
                    {c.oauth ? "app" : "token"}
                    {c.host ? ` · ${c.host}` : ""} · {c.writes ? "reads + writes" : "reads"}
                  </span>
                </span>
                <span className="ui-num whitespace-nowrap text-ui-muted">
                  {fmtDate(c.connectedAt)} · {c.lastUsedAt ? `used ${fmtAgo(c.lastUsedAt, now)}` : "never used"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <p className="mb-1 text-[13px] font-medium text-ui-fg-2">Apps connected</p>
        {apps.length === 0 ? (
          <p className="text-ui-muted">None</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {apps.map((a, i) => (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="min-w-0">
                  <DotLabel color={APP_COLOR[a.app]}>{a.app === "other" ? a.provider : APP_LABEL[a.app]}</DotLabel>
                  {a.status === "needs_reconnect" && <span className="ml-1.5 text-ui-warn">needs reconnect</span>}
                </span>
                <span className="ui-num whitespace-nowrap text-ui-muted" title={a.app === "apple_calendar" || a.app === "apple_health" ? "From the phone's sync: first and latest synced row" : undefined}>
                  {fmtDate(a.connectedAt)} · {a.lastSyncAt ? `synced ${fmtAgo(a.lastSyncAt, now)}` : "no sync yet"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

const sinceSignup = (act: Activation, isoAt: string | null) =>
  isoAt ? `+${fmtWait((new Date(isoAt).getTime() - new Date(act.signupAt).getTime()) / 1000)}` : undefined;

/** A person's first days on the kit Timeline: signup → tour → first action → AI → came back. */
export function ActivationTimeline({ act, source, now }: { act: Activation; source?: string | null; now: number }) {
  const ageH = (now - new Date(act.signupAt).getTime()) / 3_600_000;
  const d = (f: string) => inferred(act, f);
  const steps: TimelineStep[] = [
    {
      key: "signup",
      label: "Signed up",
      state: "done",
      value: (
        <span className="inline-flex flex-wrap items-center justify-end gap-x-2 gap-y-0.5">
          {source !== undefined && <Source source={source} />}
          {act.platform && <Platform act={act} />}
          {act.method && <span className="text-ui-muted">{act.method}</span>}
        </span>
      ),
      when: fmtDateTime(act.signupAt),
    },
    {
      key: "tour",
      label: "First-run tour",
      state: act.tour === "completed" ? "done" : act.tour ? "missed" : "pending",
      value: act.tour ? (
        <>
          <TourCell act={act} />
          {act.tourStep && act.tour !== "completed" && <span className="ml-1.5 text-ui-muted">at {act.tourStep}</span>}
        </>
      ) : (
        <span className="text-ui-muted">Not recorded</span>
      ),
    },
    {
      key: "first",
      label: "First action",
      state: act.firstKind ? "done" : ageH >= 24 ? "missed" : "pending",
      value: act.firstKind ? <Approx on={d("first_action_kind")}>{KIND_LONG[act.firstKind]}</Approx> : <span className="text-ui-muted">Nothing yet</span>,
      when: act.firstKind ? <Approx on={d("first_action_at")}>{sinceSignup(act, act.firstAt)}</Approx> : undefined,
    },
    {
      key: "ai",
      label: "Connected an AI",
      state: act.aiApp ? "done" : "pending",
      value: act.aiApp ? <AiCell act={act} /> : <span className="text-ui-muted">Not yet</span>,
      when: act.aiApp ? <Approx on={d("first_ai_connected_at")}>{sinceSignup(act, act.aiAt)}</Approx> : undefined,
    },
    {
      key: "d1",
      label: "Back next day",
      state: act.backD1 === null ? "pending" : act.backD1 ? "done" : "missed",
      value: act.backD1 === null ? <span className="text-ui-muted">Too soon</span> : <Approx on={d("returned_d1")}>{act.backD1 ? "Yes" : "No"}</Approx>,
    },
    {
      key: "d7",
      label: "Back in week 2",
      state: act.backD7 === null ? "pending" : act.backD7 ? "done" : "missed",
      value: act.backD7 === null ? <span className="text-ui-muted">Too soon</span> : <Approx on={d("returned_d7")}>{act.backD7 ? "Yes" : "No"}</Approx>,
    },
  ];
  return (
    <Timeline steps={steps}>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md bg-ui-sunken px-3 py-2 text-[12px] text-ui-fg-2">
        <span className="inline-flex items-center gap-2">
          First 7 days <DayStrip days={act.days7} />
        </span>
        <span className="ui-num">
          <Approx on={d("active_days_7d")}>{count(act.activeDays7, "active day")}</Approx> · {count(act.boards7, "board")} · {count(act.memories7, "memory", "memories")}
        </span>
      </div>
      <p className="mt-2 text-[12px] text-ui-muted">
        Last seen {fmtAgo(act.lastSeenAt, now)}
        {act.signupCode && ` · code ${act.signupCode}`}
        {act.handoff && " · phone → laptop handoff"}
        {!act.tracked ? " · inferred from activity" : act.derived.length > 0 ? " · ≈ inferred" : ""}
      </p>
    </Timeline>
  );
}

// ── What people use xyra for (usage.ts) ─────────────────────────────────────

export const AREA_COLOR: Record<AreaKey, string> = {
  work: "rgb(var(--ui-series-1))",
  learning: "rgb(var(--ui-series-5))",
  health: "rgb(var(--ui-series-3))",
  finance: "rgb(var(--ui-series-4))",
  social: "rgb(var(--ui-series-6))",
  personal: "rgb(var(--ui-series-2))",
  goals: "rgb(var(--ui-series-other))",
  other: SPLIT_NONE,
};
export const WRITER_COLOR: Record<Writer, string> = {
  hand: "rgb(var(--ui-series-1))",
  ai: "rgb(var(--ui-series-3))",
  connector: "rgb(var(--ui-series-other))",
};
export const WRITER_HINT =
  "Who put their memories in. In xyra = made inside xyra: typed, or through xyra's built-in AI (chat, brain dumps), web or phone. Their AI = an outside AI (Claude, ChatGPT…) saving automatically over their brain connection. Connected apps = synced in (calendar, Granola…). Counts memories and notes still in their brains, by the day they were saved.";

/** "Work · Health": the 1–2 areas someone mostly uses xyra for. */
export function AreasCell({ usage }: { usage: Usage }) {
  const top = topAreas(usage);
  if (!top.length) return <span className="text-ui-muted">—</span>;
  const title = usage.areas.map((a) => `${AREA_LABEL[a.key]}: ${a.memories} memories, ${a.boards} boards`).join("\n");
  return (
    <span className="flex max-w-[112px] flex-col gap-0.5 whitespace-nowrap" title={title}>
      {top.map((k) => (
        <DotLabel key={k} color={AREA_COLOR[k]}>
          {AREA_LABEL[k]}
        </DotLabel>
      ))}
    </span>
  );
}

/** One person's areas and who wrote their memories, for the roster drawer. Counts only. */
export function UsageDetail({ usage }: { usage: Usage }) {
  const w = usage.written;
  return (
    <div className="flex flex-col gap-3 rounded-md bg-ui-sunken px-3 py-2.5">
      <SplitBar
        title="Uses it for (memories + boards)"
        parts={usage.areas.map((a) => ({ key: a.key, label: AREA_LABEL[a.key], n: a.memories + a.boards, color: AREA_COLOR[a.key] }))}
        empty="Nothing filed yet"
      />
      <SplitBar
        title="Who wrote their memories"
        parts={(["hand", "ai", "connector"] as const).map((k) => ({ key: k, label: WRITER_LABEL[k], n: w[k], color: WRITER_COLOR[k] }))}
        empty="No memories yet"
      />
    </div>
  );
}
