import type { ReactNode } from "react";
import { Laptop, Smartphone } from "lucide-react";
import { Pill, SourceBadge, count, cx, fmtAgo, fmtDateTime, fmtPct, type Tone } from "../_ui";
import type { Plan, UseMode, UserStatus } from "./data";
import { fmtWait, type ActionKind, type Activation, type AiApp, type TourOutcome } from "./activation";

// Small presentational pieces shared by the Users and Retention tabs. No hooks,
// so they render in server and client components alike. Candidates for the
// shared kit are listed in the report (DayStrip, SplitBar, Timeline, Approx).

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
export const AI_LABEL: Record<AiApp, string> = { claude: "Claude", chatgpt: "ChatGPT", gemini: "Gemini", cursor: "Cursor", other: "Other AI" };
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
export const AI_COLOR: Record<AiApp, string> = {
  claude: "rgb(var(--ui-series-2))",
  chatgpt: "rgb(var(--ui-series-3))",
  gemini: "rgb(var(--ui-series-1))",
  cursor: "rgb(var(--ui-series-6))",
  other: "rgb(var(--ui-series-other))",
};
export const NONE_COLOR = "rgb(var(--ui-sunken))";

// Roster vocabulary (here, not in Roster.tsx, so server components can read it).
export const STATUS_META: Record<UserStatus, { label: string; hint: string; tone: Tone }> = {
  active: { label: "Active", hint: "used it in the last 7 days", tone: "good" },
  cooling: { label: "Cooling", hint: "8–30 days since last activity", tone: "warn" },
  dormant: { label: "Dormant", hint: "30+ days since last activity", tone: "bad" },
  idle: { label: "Never used", hint: "has an account, created nothing yet", tone: "neutral" },
  invited: { label: "Invited", hint: "invited to the alpha, no account yet", tone: "accent" },
  waitlist: { label: "Waitlist", hint: "on the waitlist, not invited", tone: "neutral" },
};
export const PLAN_META: Record<Plan, { label: string; tone: Tone | null }> = {
  paying: { label: "Paying", tone: "good" },
  trial: { label: "Trial", tone: "accent" },
  comped: { label: "Comped", tone: "neutral" },
  lapsed: { label: "Lapsed", tone: "bad" },
  free: { label: "Free", tone: null },
};
export const MODE_LABEL: Record<UseMode, string> = { app: "App only", both: "App + AI", ai: "AI only", none: "Not used" };

/**
 * Mark a value "≈" only when the app's view is live for this person and says
 * (or we filled) that one field by inference. Before the view ships everything
 * is inferred, and the section says so once instead of on every cell.
 */
export const inferred = (act: Activation | null | undefined, field: string) => !!act?.tracked && act.derived.includes(field);

const APPROX_TITLE = "Inferred from activity, not recorded by the app";

/** "≈" before a value the app didn't record (derived from activity rows). */
export function Approx({ on, children }: { on: boolean; children: ReactNode }) {
  if (!on) return <>{children}</>;
  return (
    <span title={APPROX_TITLE}>
      <span className="text-ui-muted" aria-hidden="true">≈</span>
      <span className="sr-only">about </span>
      {children}
    </span>
  );
}

/** Source string ("reddit", "search · google", "unknown · invite code") → badge. */
export function Source({ source }: { source: string | null }) {
  const [channel, detail] = (source ?? "unknown").split(" · ");
  return (
    <span title={detail ? `${channel} · ${detail}` : undefined}>
      <SourceBadge source={channel} />
    </span>
  );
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

export function FirstActionCell({ act, ageHours }: { act: Activation | null; ageHours?: number }) {
  if (!act) return <span className="text-ui-muted">—</span>;
  if (!act.firstKind)
    return <span className={(ageHours ?? 99) >= 24 ? "text-ui-warn" : "text-ui-muted"}>Nothing yet</span>;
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
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span className="h-2 w-2 rounded-full" style={{ background: AI_COLOR[act.aiApp] }} aria-hidden="true" />
        {AI_LABEL[act.aiApp]}
      </span>
    </Approx>
  );
}

/** Days 1–7 of someone's life: filled = active, empty = not, dashed = not yet. */
export function DayStrip({ days, label }: { days: (boolean | null)[]; label?: string }) {
  const active = days.filter(Boolean).length;
  const future = days.filter((d) => d === null).length;
  return (
    <span
      role="img"
      aria-label={label ?? `Active on ${active} of their first 7 days${future ? `, ${future} still to come` : ""}`}
      className="inline-flex items-center gap-[3px] align-middle"
    >
      {days.map((d, i) => (
        <span
          key={i}
          title={`Day ${i + 1}: ${d === null ? "not yet" : d ? "active" : "not active"}`}
          className={cx(
            "h-3.5 w-2 rounded-[2px]",
            d === true && "bg-ui-accent",
            d === false && "bg-ui-sunken ring-1 ring-inset ring-ui-line",
            d === null && "border border-dashed border-ui-line-strong",
          )}
        />
      ))}
    </span>
  );
}

export type SplitPart = { key: string; label: string; n: number; color: string };

/** One horizontal bar split into parts of a whole, with a legend that carries the words and counts. */
export function SplitBar({ parts, title, empty }: { parts: SplitPart[]; title: string; empty?: ReactNode }) {
  const total = parts.reduce((s, p) => s + p.n, 0);
  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className="text-[13px] font-medium text-ui-fg-2">{title}</span>
        {total > 0 && <span className="ui-num text-[12px] text-ui-muted">{total}</span>}
      </div>
      {total === 0 ? (
        <div className="flex h-2 items-center rounded-full border border-dashed border-ui-line-strong" aria-hidden="true" />
      ) : (
        <div className="flex h-2 w-full gap-px overflow-hidden rounded-full" role="img" aria-label={`${title}: ${parts.filter((p) => p.n).map((p) => `${p.label} ${p.n}`).join(", ")}`}>
          {parts.map((p) =>
            p.n > 0 ? <span key={p.key} className="h-full" style={{ width: `${(p.n / total) * 100}%`, background: p.color }} /> : null,
          )}
        </div>
      )}
      {total === 0 ? (
        <p className="mt-1.5 text-[12px] text-ui-muted">{empty ?? "Nothing yet"}</p>
      ) : (
        <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px]">
          {parts
            .filter((p) => p.n > 0)
            .map((p) => (
              <li key={p.key} className="inline-flex items-center gap-1 text-ui-fg-2">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.color, boxShadow: p.color === NONE_COLOR ? "inset 0 0 0 1px rgb(var(--ui-line-strong))" : undefined }} aria-hidden="true" />
                {p.label}
                <span className="ui-num text-ui-muted">{total >= 10 ? fmtPct(p.n / total, 0) : p.n}</span>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}

type Step = { key: string; label: string; state: "done" | "missed" | "pending"; value: ReactNode; when?: ReactNode };

const sinceSignup = (act: Activation, isoAt: string | null) =>
  isoAt ? `+${fmtWait((new Date(isoAt).getTime() - new Date(act.signupAt).getTime()) / 1000)}` : undefined;

/** A person's first days as a vertical timeline: signup → tour → first action → AI → came back. */
export function Timeline({ act, source, now }: { act: Activation; source?: string | null; now: number }) {
  const ageH = (now - new Date(act.signupAt).getTime()) / 3_600_000;
  const d = (f: string) => inferred(act, f);
  const steps: Step[] = [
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
    <div>
      <ol className="relative">
        {steps.map((s, i) => (
          <li key={s.key} className="relative flex items-start gap-3 pb-3 last:pb-0">
            {i < steps.length - 1 && <span className="absolute left-[5px] top-4 h-full w-px bg-ui-line" aria-hidden="true" />}
            <span
              className={cx(
                "relative mt-1 h-[11px] w-[11px] shrink-0 rounded-full",
                s.state === "done" && "bg-ui-accent",
                s.state === "missed" && "border-2 border-ui-warn-mark bg-ui-surface",
                s.state === "pending" && "border border-dashed border-ui-line-strong bg-ui-surface",
              )}
              aria-hidden="true"
            />
            <span className="sr-only">{s.state === "done" ? "Done:" : s.state === "missed" ? "Missed:" : "Not yet:"}</span>
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 text-[13px]">
              <span className="text-ui-fg">{s.label}</span>
              <span className="flex items-baseline gap-2 text-right">
                {s.value}
                {s.when && <span className="ui-num text-[12px] text-ui-muted">{s.when}</span>}
              </span>
            </div>
          </li>
        ))}
      </ol>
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
    </div>
  );
}

/** Filter toggle (aria-pressed). Client components only: it takes an onClick. */
export function Chip({ on, onClick, children, title }: { on: boolean; onClick: () => void; children: ReactNode; title?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      onClick={onClick}
      className={cx(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-[12px] font-medium leading-5 transition-colors",
        on ? "border-ui-fg bg-ui-fg text-ui-surface" : "border-ui-line bg-ui-surface text-ui-fg-2 hover:border-ui-line-strong hover:text-ui-fg",
      )}
    >
      {children}
    </button>
  );
}

/** 72 hour-of-life cells in three day groups: filled = active that hour, outline = hasn't happened yet. */
export function HourStrip({ hours, ageHours }: { hours: number[]; ageHours: number }) {
  const active = new Set(hours);
  const CELL = 4, GAP = 1, DAY_GAP = 5, H = 14;
  const x = (h: number) => h * (CELL + GAP) + Math.floor(h / 24) * DAY_GAP;
  return (
    <svg width={x(71) + CELL} height={H} role="img" aria-label={`Active in ${hours.length} of the first 72 hours`} className="block">
      {Array.from({ length: 72 }, (_, h) => {
        const future = h > ageHours;
        return (
          <rect
            key={h}
            x={x(h)}
            y={0}
            width={CELL}
            height={H}
            rx={1}
            style={{
              fill: active.has(h) ? "rgb(var(--ui-accent))" : future ? "transparent" : "rgb(var(--ui-sunken))",
              stroke: future ? "rgb(var(--ui-line-strong))" : "none",
            }}
            strokeWidth={future ? 0.5 : 0}
          />
        );
      })}
    </svg>
  );
}
