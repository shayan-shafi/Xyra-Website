import { Notice, Pill, Section, cx, fmtDayKey, type Tone } from "../_ui";
import { addDay, elapsed, fmtScore, type ScoreStatus } from "@/lib/scorecard";
import type { ScorecardData, ScorecardRow } from "./scorecardData";

// Snapshot → Goals scorecard. Metric, definition, baseline, target, where it
// stands now, and on track / behind (hit / missed from the report date). The
// period is the scorecard's own, not the range picked above.

const STATUS: Record<ScoreStatus, { label: string; tone: Tone }> = {
  not_started: { label: "Not started", tone: "neutral" },
  on_track: { label: "On track", tone: "good" },
  behind: { label: "Behind", tone: "warn" },
  hit: { label: "Hit", tone: "good" },
  missed: { label: "Missed", tone: "bad" },
  no_data: { label: "No data", tone: "neutral" },
};

export default function Scorecard({ data }: { data: ScorecardData }) {
  const last = addDay(data.endExclusive, -1);
  const totalDays = Math.round((Date.parse(`${data.endExclusive}T12:00:00Z`) - Date.parse(`${data.start}T12:00:00Z`)) / 86_400_000);
  const day = Math.round(elapsed(data.today, data.start, data.endExclusive) * totalDays);
  const started = data.today >= data.start;
  const final = data.today >= data.reportOn;
  const hits = data.rows.filter((r) => r.status === "hit" || r.status === "on_track").length;

  const aside = !started
    ? `${fmtDayKey(data.start)} → ${fmtDayKey(last)} · starts ${fmtDayKey(data.start)}`
    : `${fmtDayKey(data.start)} → ${fmtDayKey(last)} · ${final ? `${hits} of ${data.rows.length} hit` : `day ${day} of ${totalDays} · ${hits} of ${data.rows.length} on track`}`;

  return (
    <Section
      title={`${data.title} · hit or miss on ${fmtDayKey(data.reportOn)}`}
      info="Its own period, not the range above. Sign-up, AI connected, skill and import come from the Funnel tab for these dates (the same numbers as the tiles below); outreach is DMs and emails sent from the activity log. Team, test and hidden people are left out. A rate is on track once it's at its target; a count once it's at its pace for the days gone. Measure-week-1 baselines fill in after the first 7 days."
      aside={aside}
      flush
    >
      {data.notes.length > 0 && <div className="px-4 pb-2 sm:px-5"><Notice tone="warn">{data.notes.join(" · ")}</Notice></div>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] border-t border-ui-line text-[13px]">
          <thead>
            <tr className="text-left text-[12px] text-ui-muted">
              <th className="px-4 py-2 font-medium sm:pl-5">Metric</th>
              <th className="px-3 py-2 font-medium">Definition</th>
              <th className="px-3 py-2 text-right font-medium">Baseline</th>
              <th className="px-3 py-2 text-right font-medium">Target</th>
              <th className="px-3 py-2 text-right font-medium">Now</th>
              <th className="px-4 py-2 text-right font-medium sm:pr-5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ui-line border-t border-ui-line">
            {data.rows.map((r) => (
              <tr key={r.key} className="align-top">
                <td className={cx("whitespace-nowrap px-4 py-2.5 sm:pl-5", r.sub ? "pl-8 text-ui-fg-2 sm:pl-9" : "font-medium text-ui-fg")}>
                  {r.sub && <span className="mr-1 text-ui-muted">↳</span>}
                  {r.metric}
                </td>
                <td className="px-3 py-2.5 text-ui-fg-2">{r.definition}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-ui-fg-2">
                  <Baseline r={r} weekOneEnd={data.weekOneEnd} />
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums text-ui-fg">{fmtScore(r.target, r.kind)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                  <Now r={r} started={started} start={data.start} />
                </td>
                <td className="whitespace-nowrap px-4 py-2.5 text-right sm:pr-5">
                  <Pill tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Pill>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

function Baseline({ r, weekOneEnd }: { r: ScorecardRow; weekOneEnd: string }) {
  if (!r.baselineFromWeekOne) return <span title="Measured Mon Dec 14 – Sun Dec 20 with the same rules as Now: the Snapshot's baseline week">{fmtScore(r.baselineValue, r.kind)}</span>;
  if (r.baselineValue == null) return <span className="text-ui-muted" title="The first 7 days become the baseline">week 1 · {fmtDayKey(addDay(weekOneEnd, -1))}</span>;
  return <span title="Measured over the first 7 days">{fmtScore(r.baselineValue, r.kind)} <span className="text-[11px] text-ui-muted">wk 1</span></span>;
}

function Now({ r, started, start }: { r: ScorecardRow; started: boolean; start: string }) {
  if (!started) return <span className="text-ui-muted">from {fmtDayKey(start)}</span>;
  if (r.currentValue == null) return <span className="text-ui-muted">{r.current && r.current.of === 0 ? "none yet" : r.key === "outreach" ? <a className="hover:text-ui-fg" href="/admin/activity">not logged</a> : "—"}</span>;
  return (
    <span className="inline-flex flex-col items-end leading-5">
      <span className="font-medium text-ui-fg">{fmtScore(r.currentValue, r.kind)}</span>
      {r.current?.of != null && <span className="text-[11px] text-ui-muted">{r.current.n} of {r.current.of}</span>}
    </span>
  );
}
