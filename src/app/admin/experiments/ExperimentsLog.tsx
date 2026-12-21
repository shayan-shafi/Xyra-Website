"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, ConfirmButton, EmptyState, Field, Input, Notice, Pill, Section, Select, Textarea, fmtDayKey, type Tone } from "../_ui";
import {
  GOAL_OPTIONS,
  SUGGESTED_STEPS,
  fmtPct,
  groupByBenchmark,
  movedPoints,
  sentence,
  verdict,
  type ExperimentRow,
  type Verdict,
} from "@/lib/experiments";

// Tools → Experiments. Top: write the next experiment as one sentence. Below:
// every experiment, grouped by the benchmark it's chasing, with its verdict
// once the result is in.

type Draft = {
  goal: string;
  benchmark: string;
  change: string;
  step: string;
  from_pct: string;
  to_pct: string;
  started_on: string;
  check_on: string;
  result_pct: string;
  stopped: boolean;
  note: string;
};

/** A blank form; `goal` (from ?goal=, the "log an experiment" link on Analytics) fills its step and target. */
const emptyDraft = (today: string, goal?: string | null): Draft => {
  const g = GOAL_OPTIONS.find((o) => o.key === goal);
  return {
    goal: g?.key ?? "", benchmark: "", change: "", step: g?.step ?? "", from_pct: "", to_pct: g ? String(g.target) : "",
    started_on: today, check_on: "", result_pct: "", stopped: false, note: "",
  };
};

const draftOf = (r: ExperimentRow): Draft => ({
  goal: r.goal ?? "",
  benchmark: r.benchmark ?? "",
  change: r.change,
  step: r.step,
  from_pct: String(r.from_pct),
  to_pct: String(r.to_pct),
  started_on: r.started_on,
  check_on: r.check_on ?? "",
  result_pct: r.result_pct == null ? "" : String(r.result_pct),
  stopped: r.stopped,
  note: r.note ?? "",
});

const VERDICT: Record<Verdict, { label: string; tone: Tone }> = {
  running: { label: "Running", tone: "accent" },
  due: { label: "Due: add result", tone: "warn" },
  hit: { label: "Hit", tone: "good" },
  missed: { label: "Missed", tone: "bad" },
  stopped: { label: "Stopped", tone: "neutral" },
};

async function post(path: string, body: unknown) {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
}

export default function ExperimentsLog({ rows, today, goal }: { rows: ExperimentRow[]; today: string; goal?: string | null }) {
  const groups = useMemo(() => groupByBenchmark(rows), [rows]);
  const benchmarks = useMemo(() => Array.from(new Set(rows.map((r) => r.benchmark).filter((b): b is string => !!b))), [rows]);
  const steps = useMemo(() => Array.from(new Set([...SUGGESTED_STEPS, ...rows.map((r) => r.step)])), [rows]);
  const due = rows.filter((r) => verdict(r, today) === "due").length;

  return (
    <div className="space-y-5">
      <datalist id="xp-benchmarks">{benchmarks.map((b) => <option key={b} value={b} />)}</datalist>
      <datalist id="xp-steps">{steps.map((s) => <option key={s} value={s} />)}</datalist>

      <Section title="New experiment" info="Write it before the change ships. The baseline is the step's rate today; the target is what you expect after. On the check date, add the result: hit or missed follows from the numbers.">
        <ExperimentForm initial={emptyDraft(today, goal)} submitLabel="Add to log" />
      </Section>

      {due > 0 && <Notice tone="warn">{due === 1 ? "1 experiment is past its check date" : `${due} experiments are past their check date`}: add the result.</Notice>}

      {rows.length === 0 ? (
        <Card>
          <EmptyState title="No experiments yet" hint="Each one is a sentence: change X → expect step Y from A% to B%." />
        </Card>
      ) : (
        groups.map((g) => (
          <Section key={g.benchmark ?? "(none)"} title={g.benchmark ?? "No benchmark"} aside={<Score rows={g.rows} today={today} />} flush>
            <ul className="divide-y divide-ui-line border-t border-ui-line">
              {g.rows.map((r) => <ExperimentItem key={r.id} r={r} today={today} />)}
            </ul>
          </Section>
        ))
      )}
    </div>
  );
}

function Score({ rows, today }: { rows: ExperimentRow[]; today: string }) {
  const v = rows.map((r) => verdict(r, today));
  const hit = v.filter((x) => x === "hit").length;
  const measured = v.filter((x) => x === "hit" || x === "missed").length;
  const running = v.filter((x) => x === "running" || x === "due").length;
  return (
    <span>
      {measured ? `${hit} of ${measured} hit` : "none measured yet"}
      {running ? ` · ${running} running` : ""}
    </span>
  );
}

function ExperimentItem({ r, today }: { r: ExperimentRow; today: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const v = verdict(r, today);
  const moved = movedPoints(r);

  const remove = async () => {
    setErr(null);
    try {
      await post("/admin/experiments/delete", { id: r.id });
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <li className="px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5">
        <p className="min-w-0 flex-1 text-[14px] leading-6 text-ui-fg">
          <span className="font-medium">{r.change}</span>
          <span className="text-ui-muted"> → expect </span>
          <span className="font-medium">{r.step}</span>
          <span className="text-ui-muted"> from </span>
          <span className="tabular-nums">{fmtPct(r.from_pct)}</span>
          <span className="text-ui-muted"> to </span>
          <span className="tabular-nums font-medium">{fmtPct(r.to_pct)}</span>
        </p>
        {r.goal && <Pill tone="neutral">{GOAL_OPTIONS.find((g) => g.key === r.goal)?.label ?? r.goal}</Pill>}
        <Pill tone={VERDICT[v].tone}>{VERDICT[v].label}</Pill>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ui-muted">
        <span>Started {fmtDayKey(r.started_on)}</span>
        {r.check_on && <span>Check {fmtDayKey(r.check_on)}</span>}
        {r.result_pct != null && (
          <span className="text-ui-fg-2">
            Result <span className="tabular-nums font-medium">{fmtPct(r.result_pct)}</span>
            {moved != null && <span className="tabular-nums"> ({moved >= 0 ? "+" : ""}{moved} pts toward target)</span>}
          </span>
        )}
        <span className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={() => setEditing((x) => !x)}>{editing ? "Close" : v === "due" ? "Add result" : "Edit"}</Button>
          <ConfirmButton variant="ghost" question="Delete this experiment from the log? Mark it stopped instead if it just didn't work." confirmLabel="Delete" onConfirm={remove}>
            Delete
          </ConfirmButton>
        </span>
      </div>
      {r.note && !editing && <p className="mt-1.5 whitespace-pre-wrap text-[13px] text-ui-fg-2">{r.note}</p>}
      {err && <p className="mt-1 text-[13px] text-ui-bad">{err}</p>}
      {editing && (
        <div className="mt-3 rounded-md border border-ui-line bg-ui-sunken/40 p-3">
          <ExperimentForm initial={draftOf(r)} id={r.id} submitLabel="Save" withResult onDone={() => setEditing(false)} />
        </div>
      )}
    </li>
  );
}

function ExperimentForm({ initial, id, submitLabel, withResult = false, onDone }: {
  initial: Draft;
  id?: string;
  submitLabel: string;
  withResult?: boolean;
  onDone?: () => void;
}) {
  const router = useRouter();
  const [d, setD] = useState<Draft>(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = <K extends keyof Draft>(k: K) => (v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const on = (k: Exclude<keyof Draft, "stopped">) => (e: { target: { value: string } }) => set(k)(e.target.value);

  const from = Number(d.from_pct);
  const to = Number(d.to_pct);
  const preview = d.change.trim() && d.step.trim() && d.from_pct !== "" && d.to_pct !== "" && Number.isFinite(from) && Number.isFinite(to)
    ? sentence({ change: d.change.trim(), step: d.step.trim(), from_pct: from, to_pct: to })
    : null;

  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      await post("/admin/experiments/save", { ...d, ...(id ? { id } : {}) });
      if (!id) setD({ ...emptyDraft(initial.started_on), benchmark: d.benchmark });
      onDone?.();
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const k = id ?? "new";
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <Field label="Goal" htmlFor={`${k}-goal`} info="The scorecard KPI it should move. Picking one fills the step and target; Analytics stops asking for an experiment on that goal while this one runs.">
        <Select
          id={`${k}-goal`}
          value={d.goal}
          onChange={(e) => {
            const g = GOAL_OPTIONS.find((o) => o.key === e.target.value);
            setD((x) => ({ ...x, goal: e.target.value, ...(g && !x.step.trim() ? { step: g.step } : {}), ...(g && x.to_pct === "" ? { to_pct: String(g.target) } : {}) }));
          }}
        >
          <option value="">None</option>
          {GOAL_OPTIONS.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
        </Select>
      </Field>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Field label="Change X" htmlFor={`${k}-change`} required missing={!d.change.trim()} info="What you're shipping or doing differently.">
          <Input id={`${k}-change`} value={d.change} onChange={on("change")} placeholder="Skill button records when it's clicked" maxLength={400} />
        </Field>
        <Field label="Step Y" htmlFor={`${k}-step`} required missing={!d.step.trim()} info="The funnel step it should move, as a rate.">
          <Input id={`${k}-step`} list="xp-steps" value={d.step} onChange={on("step")} placeholder="AI connected → memory within 7 days" maxLength={160} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="From A%" htmlFor={`${k}-from`} required missing={d.from_pct === ""} info="The step's rate today (the baseline).">
          <Input id={`${k}-from`} inputMode="decimal" value={d.from_pct} onChange={on("from_pct")} placeholder="29" />
        </Field>
        <Field label="To B%" htmlFor={`${k}-to`} required missing={d.to_pct === ""} info="What you expect after the change.">
          <Input id={`${k}-to`} inputMode="decimal" value={d.to_pct} onChange={on("to_pct")} placeholder="60" />
        </Field>
        <Field label="Started" htmlFor={`${k}-start`} required>
          <Input id={`${k}-start`} type="date" value={d.started_on} onChange={on("started_on")} />
        </Field>
        <Field label="Check on" htmlFor={`${k}-check`} info="When the result can be measured.">
          <Input id={`${k}-check`} type="date" value={d.check_on} onChange={on("check_on")} />
        </Field>
      </div>
      <Field label="Benchmark" htmlFor={`${k}-bench`} info="The goal this serves. Experiments with the same benchmark are grouped.">
        <Input id={`${k}-bench`} list="xp-benchmarks" value={d.benchmark} onChange={on("benchmark")} placeholder="Jan 12 · 60% of new AI connects save a memory in 7 days" maxLength={160} />
      </Field>
      {withResult && (
        <div className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
          <Field label="Result %" htmlFor={`${k}-result`} info="The measured rate on the check date. Hit or missed follows from it.">
            <Input id={`${k}-result`} inputMode="decimal" value={d.result_pct} onChange={on("result_pct")} placeholder="—" />
          </Field>
          <Field label="Note" htmlFor={`${k}-note`} info="How it was measured, n, anything that muddied it.">
            <Textarea id={`${k}-note`} rows={2} value={d.note} onChange={on("note")} maxLength={2000} />
          </Field>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" disabled={busy}>{busy ? "Saving…" : submitLabel}</Button>
        {withResult && (
          <label className="flex items-center gap-1.5 text-[13px] text-ui-fg-2">
            <input type="checkbox" checked={d.stopped} onChange={(e) => set("stopped")(e.target.checked)} />
            Stopped (called off before it could be measured)
          </label>
        )}
        {preview && <p className="min-w-0 flex-1 truncate text-[13px] text-ui-muted" title={preview}>{preview}</p>}
      </div>
      {err && <p className="text-[13px] text-ui-bad">{err}</p>}
    </form>
  );
}
