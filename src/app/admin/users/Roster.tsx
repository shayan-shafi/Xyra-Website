"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Bell, ChevronRight, Laptop, Smartphone, Sparkles, StickyNote, X } from "lucide-react";
import {
  Button,
  CellStack,
  Chip,
  DraftEmailButton,
  ROSTER_PLAYBOOK,
  emailDraft,
  DataTable,
  DayStrip,
  Fields,
  Input,
  Pill,
  Segmented,
  Select,
  Stack,
  StatusLine,
  count,
  fmtDate,
  fmtDateTime,
  fmtDayKey,
  fmtInt,
  type Column,
  type Row,
} from "../_ui";
import type { AlphaUser, UserStatus } from "./data";
import { SEGMENTS } from "./signups";
import { AI_LABEL, ActivationTimeline, AreasCell, ConnectedCell, ConnectionsDetail, MODE_HINT, MODE_LABEL, PLAN_META, STATUS_META, Source, UsageDetail, aiName } from "./ui";
import { AREA_LABEL, topAreas } from "./usage";
import { normalizeAiApp } from "./activation";
import { APP_LABEL, aiForName } from "./apps";
import { HiddenList, PersonActions } from "./PersonActions";
import { fmtLastActive, lastDayKeys } from "./recent";
import { ActivityChart } from "./ActivityChart";
import GroupTools, { type GroupFilter } from "./GroupTools";

// The roster: every account and waitlist row, filterable, with the actions
// Cole uses (email these, copy, CSV, save as a group). The main view of the
// tab, open by default, most recently active first, with a last-7-days strip
// per person; a "Do this" link (#roster-<segment>) filters it to those people.

// sessionStorage key the Email Ops page reads to prefill recipients.
const RECIPIENTS_KEY = "xyra_growth_recipients";
const GROUPS_API = "/admin/growth/email/recipient-groups";

export type View = "accounts" | "waitlist";
const VIEW_STATUSES: Record<View, UserStatus[]> = { accounts: ["active", "cooling", "dormant", "idle"], waitlist: ["invited", "waitlist"] };

function csvCell(val: unknown): string {
  const s = String(val ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Checkbox inside a clickable row: don't let the click or Space open the drawer.

/** A count in a table cell: zero is muted so the real numbers stand out. */
const num = (n: number) => (n ? fmtInt(n) : <span className="text-ui-muted">0</span>);

function Sig({ children, title }: { children: ReactNode; title: string }) {
  return (
    <span title={title} className="inline-flex items-center gap-0.5 whitespace-nowrap">
      {children}
    </span>
  );
}

/** A raw agent name ("claude code") as the AI it is: its connection's classification, else the name alone. */
const agentLabel = (u: AlphaUser, n: string) => aiName(aiForName(n, u.aiConnections) ?? normalizeAiApp(n) ?? "other", n);

/**
 * Web / phone opens, outside AIs, push, admin note (the old Signals column),
 * one compact line of icons; the tooltip on each says what it means.
 */
function Signals({ u }: { u: AlphaUser }) {
  const ais = [...new Set(u.agentNames.map((n) => agentLabel(u, n)))];
  if (!u.webOpens30 && !u.phoneOpens30 && !ais.length && !u.pushEnabled && !u.adminNotes) return <span className="text-ui-muted">—</span>;
  const I = { size: 13, "aria-hidden": true } as const;
  return (
    <span className="ui-num inline-flex items-center gap-2 whitespace-nowrap text-[12px] text-ui-fg-2">
      {u.webOpens30 > 0 && (
        <Sig title={`Opened the web app ${u.webOpens30}× in the last 30 days`}>
          <Laptop {...I} />
          {u.webOpens30}
          <span className="sr-only"> web opens</span>
        </Sig>
      )}
      {u.phoneOpens30 > 0 && (
        <Sig title={`Opened the phone app ${u.phoneOpens30}× in the last 30 days`}>
          <Smartphone {...I} />
          {u.phoneOpens30}
          <span className="sr-only"> phone opens</span>
        </Sig>
      )}
      {ais.length > 0 && (
        <Sig title={`${ais.join(", ")} used their brain in the last 30 days · ${u.agentActions30} AI writes${u.agentLastUsedAt ? ` · last call ${fmtDate(u.agentLastUsedAt)}` : ""}`}>
          <Sparkles {...I} />
          {ais.length}
          <span className="sr-only"> outside AIs</span>
        </Sig>
      )}
      {u.pushEnabled && (
        <Sig title="Push notifications on">
          <Bell {...I} />
          <span className="sr-only">push on</span>
        </Sig>
      )}
      {u.adminNotes && (
        <Sig title={`Note: ${u.adminNotes}`}>
          <StickyNote {...I} />
          <span className="sr-only">has a note</span>
        </Sig>
      )}
    </span>
  );
}

const lastEmailedField = (u: AlphaUser) => ({
  label: "Last emailed",
  value: u.lastEmailed ? `${u.lastEmailed.subject} · ${fmtDate(u.lastEmailed.at)}` : "never (from Email Ops)",
});

function AccountDetail({ u, now }: { u: AlphaUser; now: number }) {
  return (
    <Stack>
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={STATUS_META[u.status].tone}>{STATUS_META[u.status].label}</Pill>
        {PLAN_META[u.plan].tone && <Pill tone={PLAN_META[u.plan].tone!}>{PLAN_META[u.plan].label}</Pill>}
        {u.planMismatch && <Pill tone="warn">app says paid</Pill>}
        {u.hidden ? <Pill>hidden</Pill> : u.internal && <Pill>team / test</Pill>}
      </div>
      <ActivityChart userId={u.key} />
      <UsageDetail usage={u.usage} />
      <ConnectionsDetail ais={u.aiConnections} apps={u.apps} now={now} />
      {u.act && <ActivationTimeline act={u.act} source={u.source} now={now} />}
      <Fields
        items={[
          { label: "Last active", value: u.lastActiveAt ? `${fmtLastActive(u.lastActiveAt, now)} · ${fmtDateTime(u.lastActiveAt)}` : "never" },
          { label: "Last 7 days", value: <DayStrip days={u.recent7} titles={lastDayKeys(now).map((k) => fmtDayKey(k))} /> },
          { label: "Boards · items", value: `${u.dashboards} · ${u.items}` },
          { label: "Days used (30d)", value: `${u.activeDays30} · ${u.appDays30} app · ${u.aiDays30} AI` },
          { label: "Outside AIs (30d)", value: u.agentNames.length ? [...new Set(u.agentNames.map((n) => agentLabel(u, n)))].join(", ") : "—" },
          { label: "AI writes (30d)", value: fmtInt(u.agentActions30) },
          { label: "Memories stored", value: `${fmtInt(u.stored)} (${u.storedFacts} facts · ${u.storedRows} rows · ${u.storedNoteMemories} from notes)` },
          { label: "Chats · dumps", value: `${u.chats} · ${u.dumps}` },
          { label: "Opens (30d)", value: `${u.webOpens30} web · ${u.phoneOpens30} phone` },
          { label: "Push", value: u.pushEnabled ? "on" : "off" },
          { label: "Who adds (30d)", value: MODE_LABEL[u.mode30] },
          { label: "Subscription", value: `${u.subscription ?? "none"}${u.appSubscription !== u.subscription ? ` · app says ${u.appSubscription ?? "none"}` : ""}` },
          { label: "Signed up", value: fmtDateTime(u.signedUpAt) },
          { label: "Feedback tickets", value: fmtInt(u.feedback) },
          lastEmailedField(u),
          ...(u.onWaitlist ? [{ label: "Waitlist", value: fmtDate(u.waitlistedAt) }] : []),
          ...(u.adminNotes ? [{ label: "Notes", value: u.adminNotes }] : []),
        ]}
      />
      <PersonActions u={u} />
    </Stack>
  );
}

function WaitlistDetail({ u }: { u: AlphaUser }) {
  return (
    <Stack>
      <div className="flex items-center gap-2">
        <Pill tone={STATUS_META[u.status].tone}>{STATUS_META[u.status].label}</Pill>
        {u.hidden ? <Pill>hidden</Pill> : u.internal && <Pill>team / test</Pill>}
        <Source source={u.source} />
      </div>
      <Fields
        items={[
          { label: "Joined waitlist", value: fmtDate(u.waitlistedAt) },
          lastEmailedField(u),
          ...(u.adminNotes ? [{ label: "Notes", value: u.adminNotes }] : []),
        ]}
      />
      <PersonActions u={u} />
    </Stack>
  );
}

export default function Roster({ users: all, now, initialView }: { users: AlphaUser[]; now: number; initialView?: View }) {
  // ?view=waitlist (where the retired /admin/growth lands) opens the roster on the waitlist.
  const [open, setOpen] = useState(true);
  const [view, setView] = useState<View>(initialView ?? "accounts");
  const [showTeam, setShowTeam] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<UserStatus | "">("");
  const [segKey, setSegKey] = useState("");
  // Set when a Do-this link opened the roster: shows who these are and what to do next.
  const [fromAction, setFromAction] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupFilter, setGroupFilter] = useState<GroupFilter>(null);
  const box = useRef<HTMLDetailsElement>(null);

  // "#roster-paying-quiet" (from Do this) → open, real accounts, that segment.
  useEffect(() => {
    function fromHash() {
      const h = decodeURIComponent(window.location.hash.slice(1));
      if (!h.startsWith("roster")) return;
      const key = h.replace(/^roster-?/, "");
      setOpen(true);
      if (key && SEGMENTS.some((s) => s.key === key)) {
        setView(key === "invited-no-account" ? "waitlist" : "accounts");
        setShowTeam(false);
        setStatusFilter("");
        setSearch("");
        setSelected(new Set());
        setSegKey(key);
        setFromAction(true);
      }
      requestAnimationFrame(() => box.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
    fromHash();
    if (initialView) requestAnimationFrame(() => box.current?.scrollIntoView({ block: "start" }));
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, [initialView]);

  const users = useMemo(
    () => all.filter((u) => (view === "accounts" ? u.hasAccount : !u.hasAccount) && (showTeam || !u.internal)),
    [all, view, showTeam],
  );
  const counts = useMemo(
    () => ({
      accounts: all.filter((u) => u.hasAccount && (showTeam || !u.internal)).length,
      waitlist: all.filter((u) => !u.hasAccount && (showTeam || !u.internal)).length,
    }),
    [all, showTeam],
  );
  const switchView = (v: View) => {
    setFromAction(false);
    setView(v);
    setStatusFilter("");
    setSegKey("");
    setSelected(new Set());
  };

  const q = search.trim().toLowerCase();
  const seg = SEGMENTS.find((s) => s.key === segKey);
  const matchesSearch = useCallback(
    (u: AlphaUser) => !q || `${u.name ?? ""} ${u.email} ${u.source ?? ""} ${u.alphaStatus ?? ""}`.toLowerCase().includes(q),
    [q],
  );
  // Counts on the chips are contextual: what you'd get if you clicked it now.
  const statusCounts = useMemo(() => {
    const c: Record<UserStatus, number> = { active: 0, cooling: 0, dormant: 0, idle: 0, invited: 0, waitlist: 0 };
    for (const u of users) if (matchesSearch(u) && (!seg || seg.match(u, now))) c[u.status] += 1;
    return c;
  }, [users, matchesSearch, seg, now]);
  const viewSegments = view === "accounts" ? SEGMENTS.filter((s) => s.key !== "invited-no-account") : SEGMENTS.filter((s) => s.key === "invited-no-account");
  const segmentCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const sg of viewSegments) c[sg.key] = users.filter((u) => matchesSearch(u) && (!statusFilter || u.status === statusFilter) && sg.match(u, now)).length;
    return c;
  }, [users, matchesSearch, statusFilter, viewSegments, now]);

  const filtered = useMemo(
    () =>
      users.filter(
        (u) =>
          matchesSearch(u) &&
          (!statusFilter || u.status === statusFilter) &&
          (!seg || seg.match(u, now)) &&
          (!groupFilter || groupFilter.emails.has(u.email.toLowerCase())),
      ),
    [users, matchesSearch, statusFilter, seg, now, groupFilter],
  );
  const targets = useMemo(() => (selected.size > 0 ? filtered.filter((u) => selected.has(u.key)) : filtered), [filtered, selected]);
  // A segment with a playbook (Paying, gone quiet → check-in…) can open Email Ops with a written draft, not just the people.
  const segPlaybook = seg ? ROSTER_PLAYBOOK[seg.key] : undefined;
  const segDraft = useMemo(() => (segPlaybook ? emailDraft(segPlaybook, targets) : undefined), [segPlaybook, targets]);


  const activeFilters = [
    statusFilter ? { key: "status", label: STATUS_META[statusFilter].label, clear: () => setStatusFilter("") } : null,
    seg ? { key: "segment", label: seg.label, clear: () => setSegKey("") } : null,
    q ? { key: "search", label: `“${search.trim()}”`, clear: () => setSearch("") } : null,
    groupFilter ? { key: "group", label: `Group: ${groupFilter.name}`, clear: () => setGroupFilter(null) } : null,
  ].filter((f): f is { key: string; label: string; clear: () => void } => f !== null);
  const clearAll = () => {
    setGroupFilter(null);
    setFromAction(false);
    setStatusFilter("");
    setSegKey("");
    setSearch("");
  };

  const exportCsv = useCallback(() => {
    const header = ["email", "name", "status", "signed_up", "last_active", "days_since_active", "active_days_30", "active_days_last_7", "last_7_days", "dashboards", "items", "chats", "dumps", "feedback", "web_opens_30", "phone_opens_30", "memories_stored", "stored_facts", "stored_board_rows", "stored_note_memories", "memories", "notes", "agent_actions_30", "agent_last_used", "agents", "push", "plan", "subscription", "app_subscription", "plan_mismatch", "uses_for", "areas", "memories_by_hand", "memories_by_ai", "memories_by_connectors", "ais_connected", "ai_connection_names", "apps_connected", "admin_notes", "last_emailed", "last_emailed_subject", "source", "tour", "first_action", "first_action_secs", "first_ai", "back_d1", "back_d7"];
    const rows = targets.map((u) =>
      [u.email, u.name, u.status, u.signedUpAt?.slice(0, 10), u.lastActiveAt?.slice(0, 10), u.daysSinceActive, u.activeDays30, u.recent7.filter(Boolean).length, u.recent7.map((d) => (d ? "1" : "0")).join(""), u.dashboards, u.items, u.chats, u.dumps, u.feedback, u.webOpens30, u.phoneOpens30, u.stored, u.storedFacts, u.storedRows, u.storedNoteMemories, u.memories, u.notes, u.agentActions30, u.agentLastUsedAt?.slice(0, 10), u.agentNames.join(" / "), u.pushEnabled ? "on" : "off", u.plan, u.subscription, u.appSubscription, u.planMismatch ? "yes" : "", topAreas(u.usage).map((k) => AREA_LABEL[k]).join(" / "), u.usage.areas.map((a) => `${AREA_LABEL[a.key]} ${a.memories + a.boards}`).join(" / "), u.usage.written.hand, u.usage.written.ai, u.usage.written.connector, u.aisConnected.map((a) => AI_LABEL[a]).join(" / "), u.aiConnections.map((c) => c.name).join(" / "), u.apps.map((a) => (a.app === "other" ? a.provider : APP_LABEL[a.app])).join(" / "), u.adminNotes, u.lastEmailed?.at.slice(0, 10), u.lastEmailed?.subject, u.source, u.act?.tour, u.act?.firstKind, u.act?.firstSecs == null ? "" : Math.round(u.act.firstSecs), u.act?.aiApp, u.act?.backD1, u.act?.backD7]
        .map(csvCell)
        .join(","),
    );
    const blob = new Blob([[header.join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `xyra-users-${segKey || statusFilter || "all"}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }, [targets, segKey, statusFilter]);

  const copyEmails = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(targets.map((u) => u.email).join(", "));
      setMsg(`Copied ${targets.length} email${targets.length === 1 ? "" : "s"}`);
    } catch {
      setMsg("Clipboard blocked: use Export CSV");
    }
  }, [targets]);

  const emailThese = useCallback(() => {
    try {
      sessionStorage.setItem(RECIPIENTS_KEY, JSON.stringify(targets.map((u) => ({ name: u.name, email: u.email, refCode: null }))));
      window.location.href = "/admin/growth/email";
    } catch {
      setMsg("Couldn't stage recipients (storage blocked): use Export CSV");
    }
  }, [targets]);

  const saveGroup = useCallback(async () => {
    const day = new Date().toISOString().slice(0, 10);
    const name = groupName.trim() || (seg ? `${seg.label} — ${day}` : `Users ${statusFilter || "all"} — ${day}`);
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(GROUPS_API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description: seg ? `Users tab · ${seg.hint}` : `Users tab · ${statusFilter || "all"}${search ? ` · "${search}"` : ""}`,
          members: targets.map((u) => ({ email: u.email, name: u.name })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMsg(json.error ?? `Save failed (${res.status})`);
        return;
      }
      setMsg(`Saved “${json.name}” with ${json.memberCount} people: it's in Email Ops → Groups`);
      setGroupName("");
    } catch (e) {
      setMsg(`Save error: ${String(e)}`);
    } finally {
      setBusy(false);
    }
  }, [targets, groupName, seg, statusFilter, search]);

  const columns: Column[] =
    view === "accounts"
      ? [
          { key: "who", header: "Person", sortable: true },
          { key: "status", header: <span title={`Status, plan, and who adds. ${MODE_HINT}`}>Status</span>, sortable: true, hideBelow: "sm" },
          { key: "uses", header: <span title="The life areas most of their memories and boards are filed under">Used for</span>, sortable: true, hideBelow: "md" },
          { key: "conn", header: <span title="Outside AIs (Claude, ChatGPT…) and apps (calendars, Gmail, Granola…) connected to their brain now. Hover a cell for dates.">Connected</span>, sortable: true, hideBelow: "lg" },
          { key: "week", header: <span title="Active each of the last 7 days, Chicago time. Today is on the right.">Last 7 days</span>, sortable: true },
          { key: "last", header: "Last active", numeric: true, sortable: true },
          { key: "days", header: <span title="Days active in the last 30">Days/30</span>, numeric: true, sortable: true, hideBelow: "sm" },
          { key: "mem", header: <span title="Memory meter: 1 per fact, 1 per board row, 1 per 280 characters of a note">Memories</span>, numeric: true, sortable: true, hideBelow: "md" },
          { key: "boards", header: "Boards", numeric: true, sortable: true, hideBelow: "md" },
          { key: "items", header: <span title="Board items">Items</span>, numeric: true, sortable: true, hideBelow: "lg" },
          { key: "chats", header: <span title="Chat messages + brain dumps">Chats</span>, numeric: true, sortable: true, hideBelow: "md" },
          { key: "fb", header: <span title="Feedback tickets">Feedback</span>, numeric: true, sortable: true, hideBelow: "lg" },
          { key: "signals", header: <span title="Last 30 days: web and phone app opens, outside AIs, push on, admin note">Signals</span>, hideBelow: "lg" },
        ]
      : [
          { key: "who", header: "Person", sortable: true },
          { key: "status", header: "Status", sortable: true },
          { key: "joined", header: "Joined", numeric: true, sortable: true },
          { key: "source", header: "Source", sortable: true, hideBelow: "sm" },
          { key: "invited", header: "Invited", numeric: true, sortable: true, hideBelow: "md" },
        ];

  const STATUS_RANK: Record<UserStatus, number> = { active: 0, cooling: 1, dormant: 2, idle: 3, invited: 4, waitlist: 5 };
  const dayTitles = lastDayKeys(now).map((k, i, all) => (i === all.length - 1 ? `Today, ${fmtDayKey(k)}` : i === all.length - 2 ? `Yesterday, ${fmtDayKey(k)}` : fmtDayKey(k)));
  const rows: Row[] = filtered.map((u) => {
    const who = (
      <CellStack
        primary={
          <>
            {u.name ?? <span className="text-ui-muted">no name</span>}
            {u.internal && <span className="ml-1.5 text-[11px] text-ui-muted">team</span>}
          </>
        }
        secondary={<span className="font-mono text-[11px]">{u.email}</span>}
      />
    );
    const plan = PLAN_META[u.plan];
    const status = (
      <span className="inline-flex flex-wrap items-center gap-1">
        <Pill tone={STATUS_META[u.status].tone}>{STATUS_META[u.status].label}</Pill>
        {plan.tone && (
          <span title={u.subscription ? `Stripe: ${u.subscription}` : undefined}>
            <Pill tone={plan.tone}>{plan.label}</Pill>
          </span>
        )}
        {u.planMismatch && (
          <span title={`The app says ${u.appSubscription}; Stripe has no paying subscription`}>
            <Pill tone="warn">app says paid</Pill>
          </span>
        )}
        {u.hasAccount && u.mode30 !== "none" && (
          <span className="basis-full whitespace-nowrap text-[11px] text-ui-muted" title={MODE_HINT}>
            {MODE_LABEL[u.mode30]}
          </span>
        )}
      </span>
    );
    const t = (iso: string | null) => (iso ? new Date(iso).getTime() : null);
    if (view === "waitlist")
      return {
        id: u.key,
        muted: u.internal,
        selectLabel: `Select ${u.email}`,
        cells: {
          who,
          status,
          joined: fmtDate(u.waitlistedAt),
          source: <Source source={u.source} />,
          invited: u.alphaInvitedAt ? fmtDate(u.alphaInvitedAt) : <span className="text-ui-muted">no</span>,
        },
        sort: { who: u.name ?? u.email, status: STATUS_RANK[u.status], joined: t(u.waitlistedAt), source: u.source, invited: t(u.alphaInvitedAt) },
        detail: <WaitlistDetail u={u} />,
        detailTitle: u.name ?? u.email,
        detailSubtitle: u.email,
      };
    return {
      id: u.key,
      muted: u.internal,
      selectLabel: `Select ${u.email}`,
      cells: {
        who,
        status,
        uses: <AreasCell usage={u.usage} />,
        conn: <ConnectedCell ais={u.aiConnections} apps={u.apps} />,
        week: (
          <DayStrip
            days={u.recent7}
            titles={dayTitles}
            label={`Active on ${u.recent7.filter(Boolean).length} of the last 7 days${u.recent7[6] ? ", including today" : u.recent7[5] ? ", including yesterday" : ""}`}
          />
        ),
        last: (
          <span className="whitespace-nowrap text-ui-fg-2" title={u.lastActiveAt ? fmtDateTime(u.lastActiveAt) : undefined}>
            {fmtLastActive(u.lastActiveAt, now)}
          </span>
        ),
        days: num(u.activeDays30),
        mem: <span title={`${fmtInt(u.storedFacts)} facts · ${fmtInt(u.storedRows)} board rows · ${fmtInt(u.storedNoteMemories)} from notes`}>{num(u.stored)}</span>,
        boards: num(u.dashboards),
        items: num(u.items),
        chats: <span title={`${fmtInt(u.chats)} chat messages · ${fmtInt(u.dumps)} brain dumps`}>{num(u.chats + u.dumps)}</span>,
        fb: num(u.feedback),
        signals: <Signals u={u} />,
      },
      sort: {
        who: u.name ?? u.email,
        status: STATUS_RANK[u.status],
        uses: topAreas(u.usage)[0] ?? null,
        conn: u.aisConnected.length + u.apps.length,
        // Most recent day weighs most: active today sorts above active 6 days ago.
        week: u.recent7.reduce((n, d, i) => n + (d ? 2 ** i : 0), 0),
        last: t(u.lastActiveAt),
        days: u.activeDays30,
        mem: u.stored,
        boards: u.dashboards,
        items: u.items,
        chats: u.chats + u.dumps,
        fb: u.feedback,
      },
      detail: <AccountDetail u={u} now={now} />,
      detailTitle: u.name ?? u.email,
      detailSubtitle: u.name ? u.email : undefined,
    };
  });

  return (
    <details
      id="roster"
      ref={box}
      open={open}
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
      className="group scroll-mt-16 rounded-[10px] border border-ui-line bg-ui-surface"
    >
      <summary className="flex min-h-[44px] cursor-pointer select-none items-center gap-1.5 rounded-[10px] px-4 py-2.5 sm:px-5">
        <ChevronRight size={15} className="text-ui-muted transition-transform group-open:rotate-90" aria-hidden="true" />
        <span className="text-[14px] font-semibold text-ui-fg">Roster</span>
        <span className="ml-auto text-[13px] text-ui-muted">
          {fmtInt(counts.accounts)} accounts · {fmtInt(counts.waitlist)} waitlist
        </span>
      </summary>

      {open && (
        <div className="border-t border-ui-line">
          <div className="flex flex-col gap-2.5 px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-center gap-2">
              <Segmented
                label="Roster view"
                value={view}
                onChange={switchView}
                options={[
                  { value: "accounts", label: "Accounts", count: counts.accounts },
                  { value: "waitlist", label: "Waitlist", count: counts.waitlist },
                ]}
              />
              <Input
                size="sm"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, source"
                aria-label="Search the roster"
                className="w-auto min-w-[140px] flex-1 sm:max-w-[260px]"
              />
              <label className="ml-auto inline-flex items-center gap-1.5 text-[12px] text-ui-fg-2" title="Team, test and hidden people are left out of every number on this page">
                <input type="checkbox" checked={showTeam} onChange={(e) => setShowTeam(e.target.checked)} className="h-3.5 w-3.5" />
                Show team
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Status">
              <Chip on={statusFilter === ""} onClick={() => setStatusFilter("")}>
                All <span className="ui-num opacity-70">{users.filter((u) => matchesSearch(u) && (!seg || seg.match(u, now))).length}</span>
              </Chip>
              {VIEW_STATUSES[view].map((s) => (
                <Chip key={s} on={statusFilter === s} onClick={() => setStatusFilter(statusFilter === s ? "" : s)} title={STATUS_META[s].hint}>
                  {STATUS_META[s].label} <span className="ui-num opacity-70">{statusCounts[s]}</span>
                </Chip>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Segments">
              {viewSegments.map((s) => (
                <Chip key={s.key} on={segKey === s.key} onClick={() => setSegKey(segKey === s.key ? "" : s.key)} title={s.hint}>
                  {s.label} <span className="ui-num opacity-70">{segmentCounts[s.key]}</span>
                </Chip>
              ))}
            </div>

            {fromAction && seg && segKey && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md border border-ui-line bg-ui-sunken px-3 py-2 text-[13px] text-ui-fg">
                <span className="min-w-0 flex-1">
                  <span className="font-medium">
                    {count(filtered.length, "person", "people")}: {seg.label.toLowerCase()}
                  </span>{" "}
                  <span className="text-ui-fg-2">({seg.hint}).</span> Email them below, or click a name to see what they&apos;ve done.
                </span>
                <Button size="sm" variant="primary" onClick={emailThese} disabled={targets.length === 0}>
                  Email {targets.length === 1 ? "them" : `these ${targets.length}`}
                </Button>
                {segDraft && <DraftEmailButton draft={segDraft} asButton label="Draft email" />}
                <button type="button" onClick={() => { setFromAction(false); setSegKey(""); }} className="text-[12px] font-medium text-ui-accent-text hover:underline">
                  Show everyone
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 border-t border-ui-line pt-2.5">
              <span className="ui-num text-[12px] text-ui-muted">
                {fmtInt(filtered.length)} shown{selected.size > 0 && ` · ${selected.size} selected`}
              </span>
              {activeFilters.map((f) => (
                <button key={f.key} type="button" onClick={f.clear} className="inline-flex items-center gap-1 rounded bg-ui-sunken px-1.5 text-[12px] leading-5 text-ui-fg-2 hover:text-ui-fg" aria-label={`Remove filter ${f.label}`}>
                  {f.label} <X size={12} aria-hidden="true" />
                </button>
              ))}
              {activeFilters.length > 1 && (
                <button type="button" onClick={clearAll} className="text-[12px] font-medium text-ui-accent-text hover:underline">
                  Clear all
                </button>
              )}
              <div className="ml-auto flex flex-wrap items-center gap-1.5">
                <Button size="sm" variant="primary" onClick={emailThese} disabled={targets.length === 0}>
                  Email {selected.size > 0 ? "selected" : "these"} ({targets.length})
                </Button>
                {segDraft && !fromAction && <DraftEmailButton draft={segDraft} asButton label="Draft email" />}
                <Button size="sm" variant="secondary" onClick={copyEmails} disabled={targets.length === 0}>
                  Copy emails
                </Button>
                <Button size="sm" variant="secondary" onClick={exportCsv} disabled={targets.length === 0}>
                  Export CSV
                </Button>
                <Input
                  size="sm"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Group name (optional)"
                  aria-label="Group name"
                  className="w-40"
                />
                <Button size="sm" variant="secondary" onClick={saveGroup} disabled={busy || targets.length === 0}>
                  {busy ? "Saving…" : "Save as new group"}
                </Button>
                <GroupTools
                  targets={targets.map((u) => ({ email: u.email, name: u.name }))}
                  selectedCount={selected.size}
                  filter={groupFilter}
                  onFilter={(f) => {
                    setGroupFilter(f);
                    setSelected(new Set());
                  }}
                  onMsg={setMsg}
                />
              </div>
            </div>
            <StatusLine status={msg ? { tone: "info", text: msg } : null} />
          </div>
          <DataTable
            key={view}
            columns={columns}
            rows={rows}
            defaultSort={view === "accounts" ? { key: "last", dir: "desc" } : { key: "joined", dir: "desc" }}
            limit={25}
            empty={activeFilters.length ? "No one matches these filters" : "No one here yet"}
            caption="Roster"
            selection={{ selected, onChange: setSelected }}
          />
          <HiddenList users={all} />
        </div>
      )}
    </details>
  );
}
