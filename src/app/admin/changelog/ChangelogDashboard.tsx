"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { ShipEvent, ShipKind, SummaryItem } from "@/lib/changelog";
import {
  ActionList,
  Button,
  Delta,
  EmptyState,
  KpiRow,
  KpiTile,
  Notice,
  Overview,
  PageHeader,
  Pill,
  Section,
  Segmented,
  Stack,
  TrendChart,
  count,
  cx,
  doThis,
  fmtDayKey,
  fmtInt,
  fmtPct,
  type Action,
} from "../_ui";
import { ReleaseChart, type ReleaseMarker } from "./ReleaseChart";
import type { ChangelogData, Compare, PendingPhone } from "./data";

// Changelog: what shipped, and did it move anything? SPEC §9.10.
// Client component (kind filter, inline editor, summary writer). `now` comes
// from the server so relative times render the same on both sides.
//
// Writes, all unchanged server routes:
//   POST /admin/changelog/save       hand-edit headline/items/note, or resetSummary
//   POST /admin/changelog/summarize  { id } rewrite one, { missing } write ≤ 10
// Rewriting a summary that exists asks first; a HAND-EDITED one says so and
// uses the danger button, since the reset throws the edits away.

const DAY = 86_400_000;
const TZ = "America/Chicago";
const dayKey = (t: string | number) => new Date(t).toLocaleDateString("en-CA", { timeZone: TZ });
const clock = (t: string) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: TZ });
const weekday = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

// Fixed categorical slots (validated palette), always shown with the label.
const KINDS: { key: ShipKind; label: string; short: string; slot: number }[] = [
  { key: "web", label: "Web app", short: "Web", slot: 1 },
  { key: "website", label: "Website", short: "Website", slot: 2 },
  { key: "functions", label: "Functions", short: "Functions", slot: 3 },
  { key: "database", label: "Database", short: "DB", slot: 4 },
  { key: "phone", label: "Phone", short: "Phone", slot: 5 },
];
const KIND = Object.fromEntries(KINDS.map((k) => [k.key, k])) as Record<ShipKind, (typeof KINDS)[number]>;
const kindColor = (k: ShipKind) => `rgb(var(--ui-series-${KIND[k]?.slot ?? 1}))`;
const TYPES = ["new", "fixed", "under_the_hood"] as const;
const SECTION_LABEL: Record<SummaryItem["type"], string> = { new: "New", fixed: "Fixed", under_the_hood: "Under the hood" };
const INITIAL_DAYS = 10;

type Filter = "all" | ShipKind;

function KindBadge({ kind }: { kind: ShipKind }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] font-medium text-ui-fg">
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: kindColor(kind) }} aria-hidden="true" />
      {KIND[kind]?.label ?? kind}
    </span>
  );
}

async function post(path: string, body: unknown) {
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const headlineOf = (e: ShipEvent) => e.summary?.headline ?? e.commits[0]?.subject ?? "No commits recorded";

// ── before / after for a release day ────────────────────────────────────────

function CompareChips({ c }: { c: Compare }) {
  if (c.days === 0) return <span className="text-[12px] text-ui-muted">before/after after the first full day</span>;
  const chip = (label: string, before: number, after: number, base: number) => (
    <span className="inline-flex items-baseline gap-1.5 whitespace-nowrap">
      <span className="text-ui-muted">{label}</span>
      <span className="ui-num text-ui-fg">
        {before.toFixed(1)} → {after.toFixed(1)}
      </span>
      {before > 0 && Math.abs(after - before) >= 0.05 && <Delta value={(after - before) / before} format="pct" base={base} />}
    </span>
  );
  return (
    <span className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 text-[12px]">
      {chip("active", c.activeBefore, c.activeAfter, Math.round(c.activeBefore))}
      {chip("signups", c.signupsBefore, c.signupsAfter, Math.round(c.signupsBefore * 7))}
      {chip("messages", c.messagesBefore, c.messagesAfter, Math.round(c.messagesBefore))}
      <span className="text-ui-muted">{c.days < 7 ? `avg/day · ${c.days} of 7 days after so far` : "avg/day · 7d before → after"}</span>
    </span>
  );
}

// ── one release ─────────────────────────────────────────────────────────────

const fieldCls =
  "w-full rounded-md border border-ui-line-strong bg-ui-surface px-2.5 py-1.5 text-[14px] text-ui-fg placeholder:text-ui-muted focus:border-ui-accent focus:outline-none";

function ReleaseCard({ e }: { e: ShipEvent }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<null | "save" | "summary">(null);
  const [err, setErr] = useState<string | null>(null);
  const [headline, setHeadline] = useState(e.summary?.headline ?? "");
  const [draft, setDraft] = useState(() => TYPES.map((t) => (e.summary?.items ?? []).filter((i) => i.type === t).map((i) => i.text).join("\n")));
  const [note, setNote] = useState(e.note ?? "");

  const run = async (kind: "save" | "summary", fn: () => Promise<unknown>) => {
    setBusy(kind);
    setErr(null);
    try {
      await fn();
      router.refresh();
    } catch (x) {
      setErr(String((x as Error).message ?? x));
    } finally {
      setBusy(null);
    }
  };

  const startEdit = () => {
    // Start from what's saved now (the card may have been refreshed since).
    setHeadline(e.summary?.headline ?? "");
    setDraft(TYPES.map((t) => (e.summary?.items ?? []).filter((i) => i.type === t).map((i) => i.text).join("\n")));
    setNote(e.note ?? "");
    setConfirming(false);
    setEditing(true);
  };

  const save = () =>
    run("save", async () => {
      const items = TYPES.flatMap((t, i) => draft[i].split("\n").map((s) => s.trim()).filter(Boolean).map((text) => ({ type: t, text })));
      await post("/admin/changelog/save", { id: e.id, headline, items, note });
      setEditing(false);
    });

  const writeSummary = () =>
    run("summary", async () => {
      setConfirming(false);
      if (e.summary_edited) {
        await post("/admin/changelog/save", { id: e.id, resetSummary: true });
      }
      await post("/admin/changelog/summarize", { id: e.id });
    });

  const ref =
    e.kind === "phone" ? (e.ref ? `build ${e.ref}` : e.status === "queued" ? "build queued" : null) : e.kind === "functions" || e.kind === "database" ? e.ref : null;

  return (
    <li className="rounded-[10px] border border-ui-line bg-ui-surface px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <KindBadge kind={e.kind} />
        <span className="ui-num text-[12px] text-ui-muted">{clock(e.shipped_at)}</span>
        {e.sha && <code className="font-mono text-[12px] text-ui-muted">{e.sha.slice(0, 7)}</code>}
        {e.branch && <span className="max-w-[12rem] truncate text-[12px] text-ui-muted">{e.branch}</span>}
        {ref && <span className="max-w-[16rem] truncate text-[12px] text-ui-muted">{ref}</span>}
        {e.status === "queued" && <Pill tone="warn">queued · not on TestFlight yet</Pill>}
        {e.status === "failed" && <Pill tone="bad">failed</Pill>}
        {e.summary_edited && <Pill>edited</Pill>}
      </div>

      {!editing ? (
        <>
          <p className="mt-1.5 text-[14px] font-medium leading-5 text-ui-fg">{headlineOf(e)}</p>
          {e.summary && e.summary.items.length > 0 && (
            <div className="mt-1.5 grid gap-x-6 gap-y-1.5 sm:grid-cols-[max-content_1fr]">
              {TYPES.map((t) => {
                const items = e.summary!.items.filter((i) => i.type === t);
                if (!items.length) return null;
                return (
                  <div key={t} className="contents">
                    <span className="pt-px text-[12px] font-medium text-ui-muted">{SECTION_LABEL[t]}</span>
                    <ul className="list-disc space-y-0.5 pl-4 text-[13px] leading-5 text-ui-fg-2 marker:text-ui-muted">
                      {items.map((i, k) => (
                        <li key={k}>{i.text}</li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
          {e.note && <p className="mt-1.5 text-[13px] italic text-ui-fg-2">{e.note}</p>}
        </>
      ) : (
        <div className="mt-2.5 flex flex-col gap-2.5">
          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-ui-fg-2">Headline</span>
            <input value={headline} onChange={(x) => setHeadline(x.target.value)} className={fieldCls} autoFocus />
          </label>
          {TYPES.map((t, i) => (
            <label key={t} className="block">
              <span className="mb-1 block text-[12px] font-medium text-ui-fg-2">
                {SECTION_LABEL[t]} <span className="font-normal text-ui-muted">· one per line</span>
              </span>
              <textarea
                value={draft[i]}
                rows={Math.max(2, draft[i].split("\n").length)}
                onChange={(x) => setDraft((d) => d.map((v, j) => (j === i ? x.target.value : v)))}
                className={cx(fieldCls, "resize-y text-[13px]")}
              />
            </label>
          ))}
          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-ui-fg-2">Note</span>
            <textarea value={note} rows={2} onChange={(x) => setNote(x.target.value)} className={cx(fieldCls, "resize-y text-[13px]")} />
          </label>
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {editing ? (
          <>
            <Button size="sm" variant="primary" disabled={!!busy} onClick={save}>
              {busy === "save" ? "Saving…" : "Save"}
            </Button>
            <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </>
        ) : confirming ? (
          <span
            role="group"
            aria-label="Confirm rewrite"
            className="flex flex-wrap items-center gap-1.5 rounded-md bg-ui-sunken px-2 py-1"
            onKeyDown={(k) => k.key === "Escape" && setConfirming(false)}
          >
            <span className="text-[13px] text-ui-fg">
              {e.summary_edited ? "Throw away your hand edits for a new AI summary?" : "Replace this summary with a new AI one?"}
            </span>
            <Button size="sm" variant={e.summary_edited ? "danger" : "secondary"} onClick={writeSummary} autoFocus>
              {e.summary_edited ? "Replace my edits" : "Rewrite"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
              {e.summary_edited ? "Keep mine" : "Cancel"}
            </Button>
          </span>
        ) : (
          <>
            {e.commits.length > 0 && (
              <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
                {open ? "Hide" : "Show"} {count(e.commits.length, "commit")}
              </Button>
            )}
            <Button size="sm" variant="ghost" disabled={!!busy} onClick={startEdit}>
              Edit
            </Button>
            {e.commits.length > 0 && (
              <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => (e.summary ? setConfirming(true) : writeSummary())}>
                {busy === "summary" ? "Writing…" : e.summary ? "Rewrite…" : "Write summary"}
              </Button>
            )}
          </>
        )}
        {err && (
          <span role="alert" className="text-[12px] text-ui-bad">
            {err}
          </span>
        )}
      </div>

      {open && !editing && (
        <ul className="mt-2 flex flex-col gap-1 border-t border-ui-line pt-2 text-[12px]">
          {e.commits.map((c) => (
            <li key={c.sha} className="flex min-w-0 gap-2">
              <code className="shrink-0 font-mono text-ui-muted">{c.sha.slice(0, 7)}</code>
              <span className="min-w-0 flex-1 break-words text-ui-fg-2">{c.subject}</span>
              {c.areas.length > 0 && <span className="hidden shrink-0 text-ui-muted sm:inline">{c.areas.join(" · ")}</span>}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function WaitingList({ items, now }: { items: PendingPhone[]; now: number }) {
  const row = (p: PendingPhone) => (
    <li key={p.sha} className="flex min-w-0 items-baseline gap-2 py-1.5 text-[13px]">
      <code className="shrink-0 font-mono text-[12px] text-ui-muted">{p.sha.slice(0, 7)}</code>
      <span className="min-w-0 flex-1 truncate text-ui-fg" title={p.subject}>
        {p.subject}
      </span>
      <span className="hidden shrink-0 text-[12px] text-ui-muted sm:inline">
        via {KIND[p.via]?.short.toLowerCase() ?? p.via} · {Math.floor((now - Date.parse(p.shippedAt)) / DAY)}d
      </span>
    </li>
  );
  return (
    <>
      <ul className="divide-y divide-ui-line">{items.slice(0, 6).map(row)}</ul>
      {items.length > 6 && (
        <details className="group">
          <summary className="cursor-pointer py-1 text-[13px] font-medium text-ui-accent-text hover:underline group-open:hidden">Show all {items.length}</summary>
          <ul className="divide-y divide-ui-line">{items.slice(6).map(row)}</ul>
        </details>
      )}
    </>
  );
}

// ── page ────────────────────────────────────────────────────────────────────

export default function ChangelogDashboard({ data, now }: { data: ChangelogData; now: number }) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "info" | "bad"; text: string } | null>(null);
  const [showAll, setShowAll] = useState(false);

  const live = data.events.filter((e) => e.status !== "failed");
  const visible = useMemo(() => (filter === "all" ? data.events : data.events.filter((e) => e.kind === filter)), [data.events, filter]);
  const days = useMemo(() => {
    const out: string[] = [];
    for (const e of visible) {
      const d = dayKey(e.shipped_at);
      if (out[out.length - 1] !== d) out.push(d);
    }
    return out;
  }, [visible]);

  // markers for the chart: per day, one per kind (respecting the filter)
  const markers = useMemo(() => {
    const m: Record<string, ReleaseMarker[]> = {};
    for (const k of KINDS) {
      if (filter !== "all" && filter !== k.key) continue;
      for (const e of data.events) {
        if (e.kind !== k.key || e.status === "failed") continue;
        const d = dayKey(e.shipped_at);
        const list = (m[d] ??= []);
        let mk = list.find((x) => x.key === k.key);
        if (!mk) list.push((mk = { key: k.key, color: kindColor(k.key), label: k.label, items: [] }));
        mk.items.push(headlineOf(e));
      }
    }
    return m;
  }, [data.events, filter]);

  // ── KPI inputs ───────────────────────────────────────────────────────────
  const inLast = (e: ShipEvent, from: number, to: number) => {
    const age = now - Date.parse(e.shipped_at);
    return age >= from * DAY && age < to * DAY;
  };
  const week = live.filter((e) => inLast(e, 0, 7));
  const prevWeek = live.filter((e) => inLast(e, 7, 14));
  const weekByKind = KINDS.map((k) => [k.short.toLowerCase(), week.filter((e) => e.kind === k.key).length] as const).filter(([, n]) => n);

  const series = data.series;
  const finished = series ? series.slice(0, -1) : [];
  const activeNow = avg(finished.slice(-7).map((p) => p.active));
  const activePrev = avg(finished.slice(-14, -7).map((p) => p.active));

  const lastPhoneDays = data.lastPhone ? Math.floor((now - Date.parse(data.lastPhone.shipped_at)) / DAY) : null;
  const pending = data.pendingPhone;
  const oldestPending = pending.length ? Math.floor((now - Math.min(...pending.map((p) => Date.parse(p.shippedAt)))) / DAY) : 0;
  const missing = data.events.filter((e) => !e.summary && e.commits.length > 0).length;

  // Most recent release (last 30d) followed by a ≥ 20% drop in active/day,
  // with enough people before (≥ 10/day) and ≥ 3 finished days after.
  const drop = (() => {
    for (const e of live) {
      if (now - Date.parse(e.shipped_at) > 30 * DAY) break;
      const d = dayKey(e.shipped_at);
      const c = data.compareByDay[d];
      if (!c || c.days < 3 || c.activeBefore < 10) continue;
      const ch = (c.activeAfter - c.activeBefore) / c.activeBefore;
      if (ch <= -0.2) return { e, d, c, ch };
    }
    return null;
  })();

  const actions: Action[] = doThis(
    (pending.length >= 5 || (pending.length > 0 && (lastPhoneDays ?? 99) > 14)) && {
      id: "phone",
      tone: "warn",
      text: `Ship a phone build: ${count(pending.length, "change")} waiting`,
      metric: lastPhoneDays != null ? `last ${lastPhoneDays}d ago` : "none yet",
      href: "#waiting",
    },
    !!drop && {
      id: "drop",
      tone: "bad",
      text: `Check the ${fmtDayKey(drop.d)} ${KIND[drop.e.kind].short.toLowerCase()} release: active fell ${fmtPct(-drop.ch, 0)}`,
      metric: `${Math.round(drop.c.activeBefore)} → ${Math.round(drop.c.activeAfter)}/day`,
      href: `#day-${drop.d}`,
    },
    missing > 0 && {
      id: "missing",
      tone: "info",
      text: `Write ${count(missing, "missing release note")}`,
      metric: `${missing} missing`,
      href: "#write-missing",
    },
  );

  // make sure a Do-this day link lands on a rendered day
  const dropIdx = drop ? days.indexOf(drop.d) : -1;
  const shownDays = showAll ? days : days.slice(0, Math.max(INITIAL_DAYS, dropIdx + 1));

  const writeMissing = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const j = await post("/admin/changelog/summarize", { missing: true });
      setMsg({ tone: "info", text: `Wrote ${j.written} summar${j.written === 1 ? "y" : "ies"}` });
      router.refresh();
    } catch (x) {
      setMsg({ tone: "bad", text: String((x as Error).message) });
    } finally {
      setBusy(false);
    }
  };

  const filterOptions: { value: Filter; label: string; count?: number }[] = [
    { value: "all", label: "All" },
    ...KINDS.map((k) => ({ value: k.key as Filter, label: k.short, count: data.events.filter((e) => e.kind === k.key).length })),
  ];

  let feed: ReactNode;
  if (days.length === 0) {
    feed = (
      <EmptyState
        title={data.events.length ? `No ${KIND[filter as ShipKind]?.label.toLowerCase() ?? ""} releases in the last year` : "No releases logged yet"}
        hint={data.events.length ? undefined : "They appear after the next ship script or xyra.dev deploy runs log-ship.mjs."}
      />
    );
  } else {
    feed = (
      <div className="flex flex-col gap-5">
        {shownDays.map((d) => (
          <section key={d} id={`day-${d}`} aria-label={weekday(d)} className="scroll-mt-16">
            <header className="mb-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <h3 className="text-[14px] font-semibold text-ui-fg">{weekday(d)}</h3>
              {data.compareByDay[d] && <CompareChips c={data.compareByDay[d]} />}
            </header>
            <ul className="flex flex-col gap-2">
              {visible
                .filter((e) => dayKey(e.shipped_at) === d)
                .map((e) => (
                  <ReleaseCard key={e.id} e={e} />
                ))}
            </ul>
          </section>
        ))}
        {days.length > shownDays.length && (
          <div>
            <Button size="sm" onClick={() => setShowAll(true)}>
              Show {count(days.length - shownDays.length, "more day")}
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="Changelog"
        meta={`${count(data.events.length, "release")} in the last year`}
        actions={
          <div className="max-w-[calc(100vw-32px)] overflow-x-auto [scrollbar-width:none]">
            <Segmented label="Release kind" options={filterOptions} value={filter} onChange={setFilter} />
          </div>
        }
      />

      <Overview
        kpis={
          <KpiRow>
            <KpiTile
              label="Releases (7d)"
              value={week.length}
              info="Live or queued releases of any kind in the last 7 days. Failed ones don't count."
              delta={{ value: week.length - prevWeek.length, good: "neutral", base: Math.max(week.length, prevWeek.length), vs: "vs prev 7d" }}
              foot={weekByKind.map(([l, n]) => `${n} ${l}`).join(" · ") || "nothing shipped"}
            />
            <KpiTile
              label="Active / day"
              value={series ? fmtInt(activeNow) : "—"}
              info="People who opened the app or sent a message, averaged over the last 7 finished days. Team accounts left out."
              delta={series && activePrev > 0 ? { value: (activeNow - activePrev) / activePrev, format: "pct", base: Math.round(activePrev), vs: "vs prev 7d" } : undefined}
              spark={series ? { values: series.map((p) => p.active), partialLast: true, label: "Active people per day, 60 days" } : undefined}
              foot={series ? undefined : "app database not connected"}
            />
            <KpiTile
              label="Last phone build"
              value={lastPhoneDays == null ? "—" : lastPhoneDays === 0 ? "today" : `${lastPhoneDays}d`}
              info="Days since the last phone release that didn't fail (queued builds count)."
              foot={
                data.lastPhone
                  ? `${data.lastPhone.ref ? `build ${data.lastPhone.ref} · ` : ""}${data.lastPhone.status === "queued" ? "queued" : "live"}`
                  : "none logged"
              }
              attention={lastPhoneDays == null || lastPhoneDays > 14}
            />
            <KpiTile
              label="Phone backlog"
              value={pending.length}
              info="Commits touching the phone app or shared code that are live on web or server but in no phone build yet."
              foot={pending.length ? `oldest ${oldestPending}d` : "phone is up to date"}
              attention={pending.length >= 5}
              href={pending.length ? "#waiting" : undefined}
            />
          </KpiRow>
        }
        actions={actions.length > 0 ? <ActionList items={actions} /> : undefined}
      />

      <Stack>
        {series ? (
          <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Section
              title="Active people per day"
              info="Opened the app or sent a message; team left out. Ticks are release days, coloured by kind. With this few people, read a jump as a hint, not proof."
              aside={
                <span className="hidden flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] sm:flex">
                  {KINDS.filter((k) => filter === "all" || filter === k.key).map((k) => (
                    <span key={k.key} className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full" style={{ background: kindColor(k.key) }} aria-hidden="true" />
                      {k.short}
                    </span>
                  ))}
                </span>
              }
            >
              <ReleaseChart data={series} markers={markers} label="Active people per day, last 60 days, with release markers" />
            </Section>
            <Section title="Signups per day" info="New accounts per day, team left out. Today is faded (so far)." aside={`${fmtInt(series.reduce((n, p) => n + p.signups, 0))} in 60d`}>
              <TrendChart
                data={series.map((p) => ({ x: p.day, signups: p.signups }))}
                series={[{ key: "signups", label: "Signups", kind: "bar", color: 1 }]}
                height={240}
                partialLast
                label="Signups per day, last 60 days"
              />
            </Section>
          </div>
        ) : (
          <Notice tone="info" more="Set APP_SUPABASE_SERVICE_ROLE_KEY (same key as the Users tab) to lay releases against daily activity.">
            Daily activity needs the app database
          </Notice>
        )}

        {pending.length > 0 && (
          <Section
            id="waiting"
            title="Waiting for a phone build"
            info="Commits that touch mobile/ or packages/shared/, live via web or functions, and in no phone build yet."
            aside={count(pending.length, "commit")}
          >
            <WaitingList items={pending} now={now} />
          </Section>
        )}

        <Section
          id="releases"
          title="Releases"
          info="Grouped by day (Chicago). Chips compare the 7 days before with the days after, per day on average."
          aside={
            missing > 0 ? (
              <span className="flex items-center gap-2">
                {msg && (
                  <span role="status" className={cx("text-[12px]", msg.tone === "bad" ? "text-ui-bad" : "text-ui-muted")}>
                    {msg.text}
                  </span>
                )}
                <Button id="write-missing" size="sm" disabled={busy} onClick={writeMissing} className="scroll-mt-24">
                  {busy ? "Writing…" : `Write ${Math.min(10, missing)} missing`}
                </Button>
              </span>
            ) : msg ? (
              <span role="status" className={cx("text-[12px]", msg.tone === "bad" ? "text-ui-bad" : "text-ui-muted")}>
                {msg.text}
              </span>
            ) : (
              count(visible.length, "release")
            )
          }
        >
          {feed}
        </Section>
      </Stack>
    </>
  );
}
