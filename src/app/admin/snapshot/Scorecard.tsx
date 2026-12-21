"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Notice, Pill, Section, cx, fmtAgo, fmtDayKey, type Tone } from "../_ui";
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
      info="Its own period, not the range above. Rates come from the Funnel tab's numbers for these dates (team, test and hidden people left out). A rate is on track once it's at its target; a count once it's at its pace for the days gone. Measure-week-1 baselines fill in after the first 7 days."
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
                  {r.manual ? (
                    <ManualCount r={r} ready={data.manualReady} started={started} updatedAt={data.manualUpdatedAt[r.key] ?? null} />
                  ) : (
                    <Now r={r} started={started} start={data.start} />
                  )}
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
  if (!r.baselineFromWeekOne) return <>{fmtScore(r.baselineValue, r.kind)}</>;
  if (r.baselineValue == null) return <span className="text-ui-muted" title="The first 7 days become the baseline">week 1 · {fmtDayKey(addDay(weekOneEnd, -1))}</span>;
  return <span title="Measured over the first 7 days">{fmtScore(r.baselineValue, r.kind)} <span className="text-[11px] text-ui-muted">wk 1</span></span>;
}

function Now({ r, started, start }: { r: ScorecardRow; started: boolean; start: string }) {
  if (!started) return <span className="text-ui-muted">from {fmtDayKey(start)}</span>;
  if (r.currentValue == null) return <span className="text-ui-muted">{r.current && r.current.of === 0 ? "none yet" : "—"}</span>;
  return (
    <span className="inline-flex flex-col items-end leading-5">
      <span className="font-medium text-ui-fg">{fmtScore(r.currentValue, r.kind)}</span>
      {r.current?.of != null && <span className="text-[11px] text-ui-muted">{r.current.n} of {r.current.of}</span>}
    </span>
  );
}

function ManualCount({ r, ready, started, updatedAt }: { r: ScorecardRow; ready: boolean; started: boolean; updatedAt: string | null }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(r.currentValue == null ? "" : String(r.currentValue));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!ready) return <span className="text-ui-muted" title="Run supabase/migrations/2026-12-21-admin-scorecard-counts.sql in the website project">not set up</span>;

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/admin/snapshot/scorecard/save", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: r.key, value: Number(v) }) });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      setEditing(false);
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (editing) {
    return (
      <form className="inline-flex flex-col items-end gap-1" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <span className="inline-flex items-center gap-1.5">
          <Input size="sm" className="w-20 text-right" inputMode="numeric" value={v} onChange={(e) => setV(e.target.value)} aria-label={`${r.metric} so far`} autoFocus />
          <Button size="sm" variant="primary" type="submit" disabled={busy}>{busy ? "…" : "Save"}</Button>
        </span>
        {err && <span className="text-[11px] text-ui-bad">{err}</span>}
      </form>
    );
  }
  return (
    <span className="inline-flex flex-col items-end leading-5">
      <button type="button" onClick={() => setEditing(true)} className="font-medium text-ui-fg underline decoration-ui-line-strong decoration-dotted underline-offset-4 hover:decoration-ui-fg" title="Type in the count so far">
        {started || r.currentValue != null ? fmtScore(r.currentValue ?? 0, r.kind) : "set"}
      </button>
      <span className="text-[11px] text-ui-muted">{updatedAt ? `typed ${fmtAgo(updatedAt)}` : "typed in · tap to set"}</span>
    </span>
  );
}
