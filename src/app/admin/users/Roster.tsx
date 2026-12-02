"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { ChevronRight, X } from "lucide-react";
import {
  Button,
  CellStack,
  DataTable,
  Fields,
  Pill,
  Segmented,
  Stack,

  fmtAgo,
  fmtDate,
  fmtInt,
  type Column,
  type Row,
} from "../_ui";
import type { AlphaUser, UserStatus } from "./data";
import { SEGMENTS } from "./signups";
import { AI_LABEL, Chip, MODE_LABEL, PLAN_META, STATUS_META, Source, Timeline } from "./ui";
import { normalizeAiApp } from "./activation";

// The roster: every account and waitlist row, filterable, with the actions
// Cole uses (email these, copy, CSV, save as a group). Collapsed by default;
// a "Do this" link (#roster-<segment>) opens it filtered to those people.

// sessionStorage key the Email Ops page reads to prefill recipients (same
// contract as the Growth tab's "Email selected").
const RECIPIENTS_KEY = "xyra_growth_recipients";
const GROUPS_API = "/admin/growth/email/recipient-groups";

type View = "accounts" | "waitlist";
const VIEW_STATUSES: Record<View, UserStatus[]> = { accounts: ["active", "cooling", "dormant", "idle"], waitlist: ["invited", "waitlist"] };

function csvCell(val: unknown): string {
  const s = String(val ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Checkbox inside a clickable row: don't let the click or Space open the drawer.
const stop = (e: MouseEvent | KeyboardEvent) => e.stopPropagation();

function AccountDetail({ u, now }: { u: AlphaUser; now: number }) {
  return (
    <Stack>
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={STATUS_META[u.status].tone}>{STATUS_META[u.status].label}</Pill>
        {PLAN_META[u.plan].tone && <Pill tone={PLAN_META[u.plan].tone!}>{PLAN_META[u.plan].label}</Pill>}
        {u.internal && <Pill>team / test</Pill>}
      </div>
      {u.act && <Timeline act={u.act} source={u.source} now={now} />}
      <Fields
        items={[
          { label: "Last active", value: u.lastActiveAt ? `${fmtAgo(u.lastActiveAt, now)} · ${fmtDate(u.lastActiveAt)}` : "never" },
          { label: "Days used (30d)", value: `${u.activeDays30} · ${u.appDays30} app · ${u.aiDays30} AI` },
          { label: "Outside AIs (30d)", value: u.agentNames.length ? u.agentNames.map((n) => AI_LABEL[normalizeAiApp(n) ?? "other"] ?? n).join(", ") : "—" },
          { label: "AI writes (30d)", value: fmtInt(u.agentActions30) },
          { label: "Memories stored", value: `${fmtInt(u.stored)} (${u.storedFacts} facts · ${u.storedRows} rows · ${u.storedNoteMemories} from notes)` },
          { label: "Boards · chats · dumps", value: `${u.dashboards} · ${u.chats} · ${u.dumps}` },
          { label: "Opens (30d)", value: `${u.webOpens30} web · ${u.phoneOpens30} phone` },
          { label: "Push", value: u.pushEnabled ? "on" : "off" },
          { label: "Subscription", value: u.subscription ?? "none" },
          { label: "Feedback tickets", value: fmtInt(u.feedback) },
          ...(u.onWaitlist ? [{ label: "Waitlist", value: `${fmtDate(u.waitlistedAt)}${u.alphaStatus ? ` · ${u.alphaStatus}` : ""}` }] : []),
          ...(u.adminNotes ? [{ label: "Notes", value: u.adminNotes }] : []),
        ]}
      />
    </Stack>
  );
}

function WaitlistDetail({ u }: { u: AlphaUser }) {
  return (
    <Stack>
      <div className="flex items-center gap-2">
        <Pill tone={STATUS_META[u.status].tone}>{STATUS_META[u.status].label}</Pill>
        <Source source={u.source} />
      </div>
      <Fields
        items={[
          { label: "Joined waitlist", value: fmtDate(u.waitlistedAt) },
          { label: "Alpha status", value: u.alphaStatus ?? "—" },
          { label: "Invited", value: u.alphaInvitedAt ? fmtDate(u.alphaInvitedAt) : "no" },
          ...(u.adminNotes ? [{ label: "Notes", value: u.adminNotes }] : []),
        ]}
      />
    </Stack>
  );
}

export default function Roster({ users: all, now }: { users: AlphaUser[]; now: number }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("accounts");
  const [showTeam, setShowTeam] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<UserStatus | "">("");
  const [segKey, setSegKey] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [groupName, setGroupName] = useState("");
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
      }
      requestAnimationFrame(() => box.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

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
    () => users.filter((u) => matchesSearch(u) && (!statusFilter || u.status === statusFilter) && (!seg || seg.match(u, now))),
    [users, matchesSearch, statusFilter, seg, now],
  );
  const targets = useMemo(() => (selected.size > 0 ? filtered.filter((u) => selected.has(u.key)) : filtered), [filtered, selected]);

  const toggle = useCallback((key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);
  const allSelected = filtered.length > 0 && filtered.every((u) => selected.has(u.key));
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(filtered.map((u) => u.key)));

  const activeFilters = [
    statusFilter ? { key: "status", label: STATUS_META[statusFilter].label, clear: () => setStatusFilter("") } : null,
    seg ? { key: "segment", label: seg.label, clear: () => setSegKey("") } : null,
    q ? { key: "search", label: `“${search.trim()}”`, clear: () => setSearch("") } : null,
  ].filter((f): f is { key: string; label: string; clear: () => void } => f !== null);
  const clearAll = () => {
    setStatusFilter("");
    setSegKey("");
    setSearch("");
  };

  const exportCsv = useCallback(() => {
    const header = ["email", "name", "status", "signed_up", "last_active", "days_since_active", "active_days_30", "dashboards", "items", "chats", "dumps", "feedback", "web_opens_30", "phone_opens_30", "memories_stored", "stored_facts", "stored_board_rows", "stored_note_memories", "memories", "notes", "agent_actions_30", "agent_last_used", "agents", "push", "subscription", "alpha_status", "source", "tour", "first_action", "first_action_secs", "first_ai", "back_d1", "back_d7"];
    const rows = targets.map((u) =>
      [u.email, u.name, u.status, u.signedUpAt?.slice(0, 10), u.lastActiveAt?.slice(0, 10), u.daysSinceActive, u.activeDays30, u.dashboards, u.items, u.chats, u.dumps, u.feedback, u.webOpens30, u.phoneOpens30, u.stored, u.storedFacts, u.storedRows, u.storedNoteMemories, u.memories, u.notes, u.agentActions30, u.agentLastUsedAt?.slice(0, 10), u.agentNames.join(" / "), u.pushEnabled ? "on" : "off", u.subscription, u.alphaStatus, u.source, u.act?.tour, u.act?.firstKind, u.act?.firstSecs == null ? "" : Math.round(u.act.firstSecs), u.act?.aiApp, u.act?.backD1, u.act?.backD7]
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
          { key: "pick", header: "" , className: "w-8" },
          { key: "who", header: "Person", sortable: true },
          { key: "status", header: "Status", sortable: true },
          { key: "plan", header: "Plan", sortable: true, hideBelow: "sm" },
          { key: "via", header: "Uses via", sortable: true, hideBelow: "md" },
          { key: "last", header: "Last active", numeric: true, sortable: true },
          { key: "days", header: "Days/30", numeric: true, sortable: true, hideBelow: "sm" },
          { key: "mem", header: "Memories", numeric: true, sortable: true, hideBelow: "md" },
          { key: "signed", header: "Signed up", numeric: true, sortable: true, hideBelow: "lg" },
        ]
      : [
          { key: "pick", header: "", className: "w-8" },
          { key: "who", header: "Person", sortable: true },
          { key: "status", header: "Status", sortable: true },
          { key: "joined", header: "Joined", numeric: true, sortable: true },
          { key: "source", header: "Source", sortable: true, hideBelow: "sm" },
          { key: "invited", header: "Invited", numeric: true, sortable: true, hideBelow: "md" },
        ];

  const STATUS_RANK: Record<UserStatus, number> = { active: 0, cooling: 1, dormant: 2, idle: 3, invited: 4, waitlist: 5 };
  const rows: Row[] = filtered.map((u) => {
    const pick = (
      <input
        type="checkbox"
        aria-label={`Select ${u.email}`}
        checked={selected.has(u.key)}
        onChange={() => toggle(u.key)}
        onClick={stop}
        onKeyDown={stop}
        className="h-3.5 w-3.5 accent-[rgb(var(--ui-fg))]"
      />
    );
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
    const status = <Pill tone={STATUS_META[u.status].tone}>{STATUS_META[u.status].label}</Pill>;
    const t = (iso: string | null) => (iso ? new Date(iso).getTime() : null);
    if (view === "waitlist")
      return {
        id: u.key,
        muted: u.internal,
        cells: {
          pick,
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
      cells: {
        pick,
        who,
        status,
        plan: PLAN_META[u.plan].tone ? <Pill tone={PLAN_META[u.plan].tone!}>{PLAN_META[u.plan].label}</Pill> : <span className="text-ui-muted">Free</span>,
        via: (
          <span className="whitespace-nowrap text-ui-fg-2" title={u.agentNames.length ? u.agentNames.join(", ") : undefined}>
            {MODE_LABEL[u.mode30]}
          </span>
        ),
        last: <span className="text-ui-fg-2">{u.lastActiveAt ? fmtAgo(u.lastActiveAt, now) : "never"}</span>,
        days: u.activeDays30,
        mem: fmtInt(u.stored),
        signed: fmtDate(u.signedUpAt),
      },
      sort: { who: u.name ?? u.email, status: STATUS_RANK[u.status], plan: u.plan, via: u.mode30, last: t(u.lastActiveAt), days: u.activeDays30, mem: u.stored, signed: t(u.signedUpAt) },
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
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, source"
                aria-label="Search the roster"
                className="h-7 min-w-0 flex-1 rounded-md border border-ui-line-strong bg-ui-surface px-2 text-[13px] text-ui-fg placeholder:text-ui-muted sm:max-w-[260px]"
              />
              <label className="ml-auto inline-flex items-center gap-1.5 text-[12px] text-ui-fg-2" title="Team and test accounts (xyraconsult.com, test addresses, seeds) are hidden from every number on this page">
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

            <div className="flex flex-wrap items-center gap-2 border-t border-ui-line pt-2.5">
              <label className="inline-flex items-center gap-1.5 text-[12px] text-ui-fg-2">
                <input type="checkbox" checked={allSelected} onChange={toggleAll} disabled={filtered.length === 0} className="h-3.5 w-3.5" />
                Select all
              </label>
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
                <Button size="sm" variant="secondary" onClick={copyEmails} disabled={targets.length === 0}>
                  Copy emails
                </Button>
                <Button size="sm" variant="secondary" onClick={exportCsv} disabled={targets.length === 0}>
                  Export CSV
                </Button>
                <input
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Group name (optional)"
                  aria-label="Group name"
                  className="h-7 w-40 rounded-md border border-ui-line-strong bg-ui-surface px-2 text-[12px] text-ui-fg placeholder:text-ui-muted"
                />
                <Button size="sm" variant="secondary" onClick={saveGroup} disabled={busy || targets.length === 0}>
                  {busy ? "Saving…" : "Save as group"}
                </Button>
              </div>
            </div>
            {msg && (
              <p className="text-[12px] text-ui-fg-2" role="status">
                {msg}
              </p>
            )}
          </div>
          <DataTable
            key={view}
            columns={columns}
            rows={rows}
            defaultSort={view === "accounts" ? { key: "last", dir: "desc" } : { key: "joined", dir: "desc" }}
            limit={25}
            empty={activeFilters.length ? "No one matches these filters" : "No one here yet"}
            caption="Roster"
          />
        </div>
      )}
    </details>
  );
}
