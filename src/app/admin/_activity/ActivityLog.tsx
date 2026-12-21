"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Check, Minus, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  CHANNELS,
  CHANNEL_LABEL,
  COUNT_MAX,
  EMPTY_TOTALS,
  FOUNDERS,
  KINDS,
  KIND_LABEL,
  NOTE_MAX,
  OUTREACH_KINDS,
  SOURCE_LABEL,
  activitySummaryLines,
  chicagoDay,
  cleanPerson,
  personName,
  type ActivityRow,
  type ActivityTotals,
  type Channel,
  type Kind,
} from "@/lib/growthActivityShared";
import { Button } from "../_ui/Button";
import { Chip } from "../_ui/Chip";
import { ConfirmButton } from "../_ui/Confirm";
import { Input } from "../_ui/Field";
import { Section } from "../_ui/Card";
import { StatusLine, type Status } from "../_ui/StatusLine";
import { fmtDayKey } from "../_ui/format";
import { cx } from "../_ui/cx";
import { ActivitySummary, SetupNotice } from "./ActivitySummary";

// The growth activity log, droppable into any admin page (/admin/activity,
// the Snapshot's ActivitySlot):
//
//   <ActivityLog from="2026-12-02" to="2026-12-09" />          fetches itself
//   <ActivityLog from={…} to={…} initial={await loadGrowthActivity(…)} />
//
// from/to are Chicago days (YYYY-MM-DD) or ISO instants; to is exclusive.
// Quick-add adds to that day's count ("5 more DMs"), so logging as you go
// works; Enter saves. Who and where are remembered on this device.

export type ActivityData = {
  setupNeeded: boolean;
  error: string | null;
  rows: ActivityRow[];
  counted: string[];
  totals: ActivityTotals;
};

const ENDPOINT = "/admin/activity/log";
const PREF_KEY = "xyra-admin-activity";

type Prefs = { person?: string; channel?: Channel; kind?: Kind };
function readPrefs(): Prefs {
  try {
    const raw = window.localStorage.getItem(PREF_KEY);
    const p = raw ? (JSON.parse(raw) as Prefs) : {};
    return {
      person: cleanPerson(p.person) ?? undefined,
      channel: (CHANNELS as readonly string[]).includes(p.channel ?? "") ? p.channel : undefined,
      kind: (KINDS as readonly string[]).includes(p.kind ?? "") ? p.kind : undefined,
    };
  } catch {
    return {};
  }
}
function writePrefs(p: Prefs) {
  try {
    window.localStorage.setItem(PREF_KEY, JSON.stringify(p));
  } catch {
    /* private window: just don't remember */
  }
}

async function call(method: string, body?: unknown, query = ""): Promise<{ ok: boolean; status: number; json: Record<string, unknown> }> {
  const res = await fetch(ENDPOINT + query, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, json };
}

const what = (channel: Channel, kind: Kind) => `${channel === "other" ? "" : CHANNEL_LABEL[channel] + " "}${KIND_LABEL[kind]}`;

export function ActivityLog({
  from = null,
  to = null,
  initial,
  showTotals = true,
}: {
  from?: string | null;
  to?: string | null;
  initial?: ActivityData;
  showTotals?: boolean;
}) {
  const [data, setData] = useState<ActivityData | null>(initial ?? null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const query = useMemo(() => {
    const p = new URLSearchParams();
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    const s = p.toString();
    return s ? `?${s}` : "";
  }, [from, to]);

  const reload = useCallback(async () => {
    try {
      const r = await call("GET", undefined, query);
      if (r.json && Array.isArray(r.json.rows)) {
        setData(r.json as unknown as ActivityData);
        setLoadError((r.json.error as string | null) ?? null);
      } else setLoadError((r.json.error as string) ?? `HTTP ${r.status}`);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    }
  }, [query]);

  // Fetch on mount (unless the page handed us the data) and when the window changes.
  const first = useRef(true);
  useEffect(() => {
    if (first.current && initial) {
      first.current = false;
      return;
    }
    first.current = false;
    void reload();
  }, [reload, initial]);

  const setupNeeded = !!data?.setupNeeded;

  return (
    <div className="flex flex-col gap-3">
      {setupNeeded && <SetupNotice />}
      <QuickAdd disabled={setupNeeded} onSaved={reload} />
      {showTotals && (
        <Section title="Totals" info="Per channel for this period. When the same day, person, channel and kind was logged by hand AND counted by the daily review, only the larger number counts." aside={<CopySummary totals={data?.totals ?? EMPTY_TOTALS} />}>
          {data ? <ActivitySummary totals={data.totals} /> : <p className="text-[13px] text-ui-muted">Loading…</p>}
        </Section>
      )}
      <RowList data={data} loadError={loadError} onChanged={reload} />
    </div>
  );
}

// ── Quick add ────────────────────────────────────────────────────────────────

function QuickAdd({ disabled, onSaved }: { disabled: boolean; onSaved: () => Promise<void> }) {
  const [person, setPerson] = useState<string>("cole");
  const [otherPerson, setOtherPerson] = useState("");
  const [usingOther, setUsingOther] = useState(false);
  const [channel, setChannel] = useState<Channel>("instagram");
  const [kind, setKind] = useState<Kind>("dms_sent");
  const [audience, setAudience] = useState<"cold" | "warm">("cold");
  const isOutreach = (OUTREACH_KINDS as readonly string[]).includes(kind);
  const [count, setCount] = useState("1");
  const [day, setDay] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const countRef = useRef<HTMLInputElement>(null);

  // Remembered choices load after mount (localStorage isn't there on the server).
  useEffect(() => {
    const p = readPrefs();
    if (p.person) {
      if ((FOUNDERS as readonly string[]).includes(p.person)) setPerson(p.person);
      else {
        setUsingOther(true);
        setOtherPerson(p.person);
      }
    }
    if (p.channel) setChannel(p.channel);
    if (p.kind) setKind(p.kind);
    setDay(chicagoDay());
  }, []);

  const who = usingOther ? cleanPerson(otherPerson) : person;
  const n = Number(count);
  const countOk = count.trim() !== "" && Number.isInteger(n) && n >= 1 && n <= COUNT_MAX;
  const ready = !!who && countOk && !!day && !busy && !disabled;

  function step(d: number) {
    const cur = Number.isFinite(n) ? n : 0;
    setCount(String(Math.min(COUNT_MAX, Math.max(1, Math.trunc(cur) + d))));
  }

  async function save(e?: FormEvent) {
    e?.preventDefault();
    if (!ready || !who) return;
    setBusy(true);
    setStatus({ tone: "info", text: "Saving…" });
    writePrefs({ person: who, channel, kind });
    try {
      const r = await call("POST", { mode: "add", rows: [{ day, person: who, channel, kind, ...(isOutreach ? { audience } : {}), count: n, note: note.trim() || null }] });
      if (!r.ok) {
        setStatus({ tone: "bad", text: (r.json.error as string) ?? `Couldn't save (HTTP ${r.status})` });
        return;
      }
      const saved = (r.json.rows as ActivityRow[] | undefined)?.[0];
      const today = day === chicagoDay();
      setStatus({
        tone: "good",
        text: `+${n} ${isOutreach ? `${audience} ` : ""}${what(channel, kind)} for ${personName(who)}${today ? "" : ` on ${fmtDayKey(day)}`}${saved ? ` · ${saved.count} that day` : ""}`,
      });
      setCount("1");
      setNote("");
      await onSaved();
      countRef.current?.focus();
    } catch (err) {
      setStatus({ tone: "bad", text: `Couldn't save: ${err instanceof Error ? err.message : String(err)}` });
    } finally {
      setBusy(false);
    }
  }

  const label = "w-14 shrink-0 pt-0.5 text-[12px] font-medium text-ui-muted";
  return (
    <Section title="Quick add" info="Adds to that day's count for the person, channel and kind, so you can log as you go. Enter saves.">
      <form onSubmit={save} className="flex flex-col gap-2.5">
        <div className="flex items-start gap-2">
          <span className={label}>Who</span>
          <div className="flex flex-wrap gap-1.5">
            {FOUNDERS.map((p) => (
              <Chip key={p} on={!usingOther && person === p} onClick={() => { setUsingOther(false); setPerson(p); }}>
                {personName(p)}
              </Chip>
            ))}
            <Chip on={usingOther} onClick={() => setUsingOther(true)}>
              Someone else
            </Chip>
            {usingOther && (
              <Input size="sm" className="w-36" value={otherPerson} maxLength={40} onChange={(e) => setOtherPerson(e.target.value)} placeholder="name" aria-label="Who (name)" autoComplete="off" />
            )}
          </div>
        </div>
        <div className="flex items-start gap-2">
          <span className={label}>Where</span>
          <div className="flex flex-wrap gap-1.5">
            {CHANNELS.map((c) => (
              <Chip key={c} on={channel === c} onClick={() => setChannel(c)}>
                {CHANNEL_LABEL[c]}
              </Chip>
            ))}
          </div>
        </div>
        <div className="flex items-start gap-2">
          <span className={label}>What</span>
          <div className="flex flex-wrap gap-1.5">
            {KINDS.map((k) => (
              <Chip key={k} on={kind === k} onClick={() => setKind(k)}>
                {KIND_LABEL[k]}
              </Chip>
            ))}
          </div>
        </div>
        {isOutreach && (
          <div className="flex items-start gap-2">
            <span className={label}>To</span>
            <div className="flex flex-wrap gap-1.5">
              <Chip on={audience === "cold"} onClick={() => setAudience("cold")}>
                Cold
              </Chip>
              <Chip on={audience === "warm"} onClick={() => setAudience("warm")}>
                Warm
              </Chip>
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <span className={label}>Count</span>
          <div className="flex items-center gap-1">
            <Button size="md" variant="secondary" className="w-8 px-0" onClick={() => step(-1)} aria-label="One fewer" disabled={n <= 1}>
              <Minus size={14} aria-hidden="true" />
            </Button>
            <Input
              ref={countRef}
              className={cx("w-16 text-center ui-num", !countOk && count !== "" && "border-ui-bad")}
              inputMode="numeric"
              value={count}
              onChange={(e) => setCount(e.target.value.replace(/[^\d]/g, "").slice(0, 5))}
              onFocus={(e) => e.target.select()}
              aria-label="How many"
              aria-invalid={!countOk}
            />
            <Button size="md" variant="secondary" className="w-8 px-0" onClick={() => step(1)} aria-label="One more">
              <Plus size={14} aria-hidden="true" />
            </Button>
            <Button size="md" variant="ghost" onClick={() => step(5)} aria-label="Five more">
              +5
            </Button>
          </div>
          <Input type="date" className="w-[150px]" value={day} max={chicagoDay()} onChange={(e) => setDay(e.target.value)} aria-label="Day" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={label}>Note</span>
          <Input className="min-w-[160px] flex-1" value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} placeholder="optional, e.g. which post" aria-label="Note" autoComplete="off" />
          <Button type="submit" variant="primary" disabled={!ready}>
            {busy ? "Saving…" : `Add ${countOk ? n : ""}`.trim()}
          </Button>
        </div>
        <StatusLine status={status} />
      </form>
    </Section>
  );
}

// ── Copy the summary lines ─────────────────────────────────────────────────

function CopySummary({ totals }: { totals: ActivityTotals }) {
  const [copied, setCopied] = useState(false);
  const lines = activitySummaryLines(totals);
  if (lines.length === 0) return null;
  async function copy() {
    try {
      await navigator.clipboard.writeText(lines.map((l) => `- ${l}`).join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* the lines are on the page to select */
    }
  }
  return (
    <Button size="sm" variant="ghost" onClick={copy}>
      {copied ? "Copied" : "Copy lines"}
    </Button>
  );
}

// ── Rows ───────────────────────────────────────────────────────────────────

function RowList({ data, loadError, onChanged }: { data: ActivityData | null; loadError: string | null; onChanged: () => Promise<void> }) {
  const counted = useMemo(() => new Set(data?.counted ?? []), [data]);
  const rows = useMemo(() => data?.rows ?? [], [data]);
  const byDay = useMemo(() => {
    const m = new Map<string, ActivityRow[]>();
    for (const r of rows) m.set(r.day, [...(m.get(r.day) ?? []), r]);
    return Array.from(m.entries());
  }, [rows]);

  return (
    <Section title="Logged" aside={rows.length ? <span className="ui-num">{rows.length}</span> : undefined} flush>
      {loadError && !data?.setupNeeded && <p className="px-4 pb-3 text-[13px] text-ui-bad sm:px-5">Couldn&apos;t load: {loadError}</p>}
      {!data ? (
        <p className="px-4 pb-4 text-[13px] text-ui-muted sm:px-5">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="px-4 pb-4 text-[13px] text-ui-muted sm:px-5">{data.setupNeeded ? "Nothing yet: the table isn't set up." : "Nothing logged in this period."}</p>
      ) : (
        <div className="pb-2">
          {byDay.map(([day, list]) => (
            <div key={day}>
              <div className="border-t border-ui-line bg-ui-sunken/40 px-4 py-1 text-[12px] font-medium text-ui-muted sm:px-5">{fmtDayKey(day)}</div>
              <ul>
                {list.map((r) => (
                  <RowItem key={r.id} row={r} counted={counted.has(r.id)} onChanged={onChanged} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

function RowItem({ row, counted, onChanged }: { row: ActivityRow; counted: boolean; onChanged: () => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [count, setCount] = useState(String(row.count));
  const [note, setNote] = useState(row.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!editing) {
      setCount(String(row.count));
      setNote(row.note ?? "");
    }
  }, [row, editing]);

  const n = Number(count);
  const countOk = count.trim() !== "" && Number.isInteger(n) && n >= 0 && n <= COUNT_MAX;

  async function save(e?: FormEvent) {
    e?.preventDefault();
    if (!countOk || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await call("PATCH", { id: row.id, count: n, note: note.trim() || null });
      if (!r.ok) return setError((r.json.error as string) ?? `HTTP ${r.status}`);
      setEditing(false);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function del() {
    setBusy(true);
    setError(null);
    try {
      const r = await call("DELETE", { id: row.id });
      if (!r.ok) return setError((r.json.error as string) ?? `HTTP ${r.status}`);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className={cx("border-t border-ui-line px-4 py-1.5 text-[13px] sm:px-5", !counted && "opacity-60")}>
      {editing ? (
        <form onSubmit={save} className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 text-ui-fg-2">
            {personName(row.person)} · {what(row.channel, row.kind)}
          </span>
          <Input size="sm" className="w-20 text-right ui-num" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/[^\d]/g, "").slice(0, 5))} aria-label="Count" autoFocus />
          <Input size="sm" className="min-w-[120px] flex-1" value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} placeholder="note" aria-label="Note" />
          <Button type="submit" size="sm" variant="primary" disabled={!countOk || busy} aria-label="Save">
            <Check size={14} aria-hidden="true" />
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)} aria-label="Cancel">
            <X size={14} aria-hidden="true" />
          </Button>
        </form>
      ) : (
        <div className="flex items-center gap-2">
          <span className="ui-num w-12 shrink-0 text-right font-semibold text-ui-fg">{row.count.toLocaleString("en-US")}</span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-ui-fg">
              {what(row.channel, row.kind)}
              {row.audience !== "unknown" && <span className="text-ui-muted"> · {row.audience}</span>} <span className="text-ui-muted">· {personName(row.person)}</span>
            </div>
            <div className="truncate text-[12px] text-ui-muted">
              {SOURCE_LABEL[row.source]}
              {!counted && " · not counted (another source has more)"}
              {row.note ? ` · ${row.note}` : ""}
            </div>
          </div>
          <Button size="sm" variant="ghost" className="px-1.5" onClick={() => setEditing(true)} aria-label={`Edit ${what(row.channel, row.kind)} for ${personName(row.person)}`} disabled={busy}>
            <Pencil size={14} aria-hidden="true" />
          </Button>
          <ConfirmButton variant="ghost" question="Delete this row?" confirmLabel="Delete" onConfirm={del} disabled={busy}>
            <Trash2 size={14} aria-hidden="true" />
            <span className="sr-only">Delete</span>
          </ConfirmButton>
        </div>
      )}
      {error && <p className="mt-1 text-[12px] text-ui-bad">{error}</p>}
    </li>
  );
}
