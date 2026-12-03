"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  CellStack,
  Chip,
  DraftEmailButton,
  TRACKER_PLAYBOOK,
  emailDraft,
  DataTable,
  Fields,
  HourStrip,
  Pill,
  Stack,
  StatusLine,
  fmtDate,
  type Column,
  type Row,
  type Tone,
} from "../_ui";
import { outcome72, type Outcome72, type RetentionUser } from "./metrics";
import { ActivationTimeline, FirstActionCell } from "../users/ui";

// 72-hour tracker: everyone in the period, their first three days hour by
// hour, and where they landed. "#tracker-quiet" (from Do this) opens it on
// the people still worth a personal note.

const RECIPIENTS_KEY = "xyra_growth_recipients"; // Email Ops reads this to prefill recipients

const OUTCOME: Record<Outcome72, { label: string; hint: string; tone: Tone }> = {
  inflight: { label: "In first 72h", hint: "still inside their first 72 hours", tone: "accent" },
  "inflight-quiet": { label: "Not back yet", hint: "past hour 24 and hasn't come back: the moment to nudge", tone: "warn" },
  kept: { label: "Kept", hint: "used xyra on 2+ of their first 3 days", tone: "good" },
  oneday: { label: "One and done", hint: "used it on one day, never back inside 72h", tone: "bad" },
  never: { label: "Never started", hint: "did nothing in their first 72h", tone: "neutral" },
};

// The first two are the people to act on, so the table opens on them.
const SEGMENTS: { key: string; label: string; hint: string; match: (u: RetentionUser, o: Outcome72) => boolean }[] = [
  { key: "inflight", label: "In first 72h", hint: "signed up less than 72 hours ago", match: (u) => u.ageHours < 72 },
  { key: "quiet", label: "Not back yet", hint: OUTCOME["inflight-quiet"].hint, match: (_, o) => o === "inflight-quiet" },
  { key: "kept", label: "Kept", hint: OUTCOME.kept.hint, match: (_, o) => o === "kept" },
  { key: "oneday", label: "One and done", hint: OUTCOME.oneday.hint, match: (_, o) => o === "oneday" },
  { key: "never", label: "Never started", hint: OUTCOME.never.hint, match: (_, o) => o === "never" },
  { key: "", label: "All", hint: "everyone who signed up in the period", match: () => true },
];

const MILESTONES: { key: keyof RetentionUser["ms"]; label: string }[] = [
  { key: "dump", label: "First dump or message" },
  { key: "secondSession", label: "Came back (2nd session)" },
  { key: "secondBoard", label: "Built a 2nd board" },
  { key: "reminder", label: "Set a reminder" },
  { key: "nudgeReply", label: "Answered a nudge" },
  { key: "facts3", label: "Xyra knew 3 facts" },
];

const age = (h: number) => (h < 72 ? `${Math.floor(h)}h in` : `${Math.floor(h / 24)}d ago`);

export default function Tracker({ users, now }: { users: RetentionUser[]; now: number }) {
  // Opens on the people still in their first 72h (newest first); everyone when there are none.
  const [seg, setSeg] = useState(() => (users.some((u) => u.ageHours < 72) ? "inflight" : ""));
  const [msg, setMsg] = useState<string | null>(null);
  const box = useRef<HTMLElement>(null);

  useEffect(() => {
    function fromHash() {
      const h = window.location.hash.slice(1);
      if (!h.startsWith("tracker")) return;
      const key = h.replace(/^tracker-?/, "");
      if (SEGMENTS.some((s) => s.key === key)) setSeg(key);
      requestAnimationFrame(() => box.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  const outcomes = useMemo(() => new Map(users.map((u) => [u.id, outcome72(u)])), [users]);
  const counts = useMemo(() => Object.fromEntries(SEGMENTS.map((s) => [s.key, users.filter((u) => s.match(u, outcomes.get(u.id)!)).length])), [users, outcomes]);
  const people = useMemo(() => {
    const s = SEGMENTS.find((x) => x.key === seg) ?? SEGMENTS[SEGMENTS.length - 1];
    return users.filter((u) => s.match(u, outcomes.get(u.id)!));
  }, [users, outcomes, seg]);

  // A chip with a playbook (Not back yet → check-in…) can also open Email Ops with a written draft.
  const segPlaybook = TRACKER_PLAYBOOK[seg];
  const segDraft = useMemo(() => (segPlaybook ? emailDraft(segPlaybook, people) : undefined), [segPlaybook, people]);

  const emailThese = useCallback(() => {
    try {
      sessionStorage.setItem(RECIPIENTS_KEY, JSON.stringify(people.map((u) => ({ name: u.name, email: u.email, refCode: null }))));
      window.location.href = "/admin/growth/email";
    } catch {
      setMsg("Couldn't stage recipients (storage blocked): use Copy emails");
    }
  }, [people]);
  const copyEmails = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(people.map((u) => u.email).join(", "));
      setMsg(`Copied ${people.length} email${people.length === 1 ? "" : "s"}`);
    } catch {
      setMsg("Clipboard blocked");
    }
  }, [people]);

  const columns: Column[] = [
    { key: "who", header: "Person", sortable: true },
    { key: "signed", header: "Signed up", numeric: true, sortable: true, hideBelow: "sm" },
    { key: "outcome", header: "First 72h", sortable: true },
    { key: "hours", header: "Day 1 · 2 · 3", hideBelow: "md" },
    { key: "first", header: "First action", sortable: true, hideBelow: "sm" },
    { key: "days", header: "Days used", numeric: true, sortable: true },
  ];
  const RANK: Record<Outcome72, number> = { "inflight-quiet": 0, inflight: 1, never: 2, oneday: 3, kept: 4 };
  const rows: Row[] = people.map((u) => {
    const o = outcomes.get(u.id)!;
    return {
      id: u.id,
      muted: u.internal,
      cells: {
        who: <CellStack primary={u.name ?? u.email.split("@")[0]} secondary={u.email} />,
        signed: (
          <span className="text-ui-fg-2">
            {fmtDate(u.signedUpAt)} <span className="text-ui-muted">· {age(u.ageHours)}</span>
          </span>
        ),
        outcome: (
          <span title={OUTCOME[o].hint}>
            <Pill tone={OUTCOME[o].tone}>{OUTCOME[o].label}</Pill>
          </span>
        ),
        hours: <HourStrip hours={u.hours72} ageHours={u.ageHours} />,
        first: <FirstActionCell act={u.act} ageHours={u.ageHours} />,
        days: u.activeDays.length,
      },
      sort: { who: u.name ?? u.email, signed: new Date(u.signedUpAt).getTime(), outcome: RANK[o], first: u.act.firstSecs, days: u.activeDays.length },
      detail: (
        <Stack>
          <ActivationTimeline act={u.act} now={now} />
          <div>
            <p className="mb-1.5 text-[13px] font-medium text-ui-fg-2">First 72 hours</p>
            <div className="overflow-x-auto">
              <HourStrip hours={u.hours72} ageHours={u.ageHours} />
            </div>
          </div>
          <Fields
            items={MILESTONES.map((m) => ({
              label: m.label,
              value: u.ms[m.key] === null ? <span className="text-ui-muted">—</span> : `hour ${u.ms[m.key]}`,
            }))}
          />
        </Stack>
      ),
      detailTitle: u.name ?? u.email,
      detailSubtitle: u.name ? u.email : undefined,
    };
  });

  return (
    <section ref={box} id="tracker" aria-label="72-hour tracker" className="min-w-0 scroll-mt-16 rounded-[10px] border border-ui-line bg-ui-surface">
      <header className="flex min-h-[44px] flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-3 sm:px-5">
        <h2 className="text-[14px] font-semibold text-ui-fg">72-hour tracker</h2>
        <span className="ml-auto text-[13px] text-ui-muted">Each clock starts at that person&apos;s signup</span>
      </header>
      <p className="px-4 pt-1 text-[13px] leading-5 text-ui-fg-2 sm:px-5">
        {counts.quiet > 0 ? (
          <>
            {counts.quiet} new {counts.quiet === 1 ? "person is" : "people are"} past day one and not back yet.
            <span className="font-medium text-ui-fg"> → Message them today: it&apos;s the best moment to bring them back.</span>
          </>
        ) : counts.inflight > 0 ? (
          <>
            {counts.inflight} {counts.inflight === 1 ? "person is" : "people are"} in their first 72 hours, none waiting on you yet.
            <span className="font-medium text-ui-fg"> → Check back tomorrow.</span>
          </>
        ) : (
          "No one is in their first 72 hours right now."
        )}
      </p>
      <div className="flex flex-wrap items-center gap-1.5 px-4 pb-2.5 pt-2 sm:px-5">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by first-72h outcome">
          {SEGMENTS.map((s) => (
            <Chip key={s.key || "all"} on={seg === s.key} onClick={() => setSeg(s.key)} title={s.hint}>
              {s.label} <span className="ui-num opacity-70">{counts[s.key]}</span>
            </Chip>
          ))}
        </div>
        <div className="ml-auto flex gap-1.5">
          <Button size="sm" variant="primary" onClick={emailThese} disabled={people.length === 0}>
            Email these ({people.length})
          </Button>
          {segDraft && <DraftEmailButton draft={segDraft} asButton label="Draft email" />}
          <Button size="sm" variant="secondary" onClick={copyEmails} disabled={people.length === 0}>
            Copy emails
          </Button>
        </div>
        <StatusLine status={msg ? { tone: "info", text: msg } : null} className="w-full" />
      </div>
      <DataTable
        key={seg}
        columns={columns}
        rows={rows}
        defaultSort={{ key: "signed", dir: "desc" }}
        limit={12}
        empty="No one here in this period"
        caption="72-hour tracker"
      />
    </section>
  );
}
