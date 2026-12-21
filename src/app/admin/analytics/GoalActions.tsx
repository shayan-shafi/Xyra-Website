import { ActionRow, Pill, cx, fmtDayKey, type Action, type Tone } from "../_ui";
import type { GoalGroup } from "@/lib/goalActions";
import type { ScoreStatus } from "@/lib/scorecard";

// Analytics → "Do this, by goal": one block per goals-scorecard KPI, its
// number against its target, and the few things most likely to move it
// (rules: src/lib/goalActions.ts). Below, Analytics' own rules that serve no
// goal, so nothing the old list caught goes missing.

const STATUS: Record<ScoreStatus, { label: string; tone: Tone }> = {
  not_started: { label: "Not started", tone: "neutral" },
  on_track: { label: "On track", tone: "good" },
  behind: { label: "Behind", tone: "warn" },
  hit: { label: "Hit", tone: "good" },
  missed: { label: "Missed", tone: "bad" },
  no_data: { label: "No data", tone: "neutral" },
};

export default function GoalActions({ groups, other, reportOn, start }: { groups: GoalGroup[]; other: Action[]; reportOn: string; start: string }) {
  const onTrack = groups.filter((g) => g.status === "on_track" || g.status === "hit").length;
  return (
    <section aria-label="Do this, by goal" className="rounded-[10px] border border-ui-line bg-ui-surface">
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 pb-1 pt-3 sm:px-5">
        <h2 className="text-[14px] font-semibold text-ui-fg">Do this, by goal</h2>
        <a href="/admin/snapshot" className="ml-auto text-[13px] text-ui-muted hover:text-ui-fg">
          Scorecard from {fmtDayKey(start)} · {onTrack} of {groups.length} on track · hit or miss on {fmtDayKey(reportOn)} ↗
        </a>
      </header>
      <ul className="divide-y divide-ui-line">
        {groups.map((g) => (
          <li key={g.key} className="grid gap-x-5 px-4 py-2 sm:px-5 lg:grid-cols-[13rem_minmax(0,1fr)]">
            <div className={cx("flex items-center gap-2 py-2 lg:flex-col lg:items-start lg:gap-0.5", g.sub && "lg:pl-4")}>
              <span className={cx("text-[14px] text-ui-fg", g.sub ? "text-ui-fg-2" : "font-medium")}>
                {g.sub && <span className="mr-1 text-ui-muted">↳</span>}
                {g.metric}
              </span>
              <span className="flex items-center gap-2">
                <span className="ui-num text-[13px] text-ui-fg-2">{g.line}</span>
                <Pill tone={STATUS[g.status].tone}>{STATUS[g.status].label}</Pill>
              </span>
            </div>
            {g.actions.length ? (
              <ul className="min-w-0">
                {g.actions.map((a) => <ActionRow key={a.id} a={a} />)}
              </ul>
            ) : (
              <p className="flex items-center gap-2 py-2 text-[14px] text-ui-fg-2">
                <span className={cx("h-2 w-2 rounded-full", g.status === "on_track" || g.status === "hit" ? "bg-ui-good" : "bg-ui-muted")} aria-hidden="true" />
                {g.status === "on_track" || g.status === "hit" ? "At or past target: keep doing what works" : g.status === "not_started" ? `Starts ${fmtDayKey(start)}` : "Nothing to flag from the data yet"}
              </p>
            )}
          </li>
        ))}
        {other.length > 0 && (
          <li className="grid gap-x-5 px-4 py-2 sm:px-5 lg:grid-cols-[13rem_minmax(0,1fr)]">
            <div className="py-2 text-[13px] text-ui-muted">Not tied to a goal</div>
            <ul className="min-w-0">{other.map((a) => <ActionRow key={a.id} a={a} />)}</ul>
          </li>
        )}
      </ul>
    </section>
  );
}
