"use client";

import { useMemo, useState, type ChangeEvent } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import {
  Button,
  CellStack,
  DataTable,
  Field,
  Fields,
  Input,
  Pill,
  Popover,
  Section,
  Segmented,
  Select,
  SourceBadge,
  Stack,
  StatusLine,
  count,
  fmtDate,
  fmtInt,
  type Column,
  type Row,
} from "../_ui";
import { channelLabel } from "@/lib/classifySource";
import type { GrowthUser } from "./data";
import { STATUS, VIEWS, candidateStatus, channelOf, inView, type CandidateStatus, type View } from "./model";

// Candidates: the waitlist as a pick list. Search + status segments + "More
// filters", then select people and Copy / Export CSV / Email them (Email
// stages recipients in sessionStorage and opens Email Ops, which reads the
// same key). Nothing here writes to the database.

const RECIPIENTS_KEY = "xyra_growth_recipients";
const DAY = 86_400_000;

const VIEW_LABEL: Record<View, string> = { all: "All", waiting: "Waiting", applied: "Applied", invited: "Invited", referrers: "3+ refs" };

type Filters = { source: string; campaign: string; minRefs: number; from: string; to: string; alpha: string };
const NO_FILTERS: Filters = { source: "", campaign: "", minRefs: 0, from: "", to: "", alpha: "" };

function csvCell(val: unknown): string {
  const s = String(val ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function Answer({ label, text }: { label: string; text: string | null }) {
  return (
    <div>
      <h3 className="mb-1 text-[13px] font-medium text-ui-fg-2">{label}</h3>
      <p className="whitespace-pre-wrap text-[14px] leading-5 text-ui-fg">{text || <span className="text-ui-muted">—</span>}</p>
    </div>
  );
}

function detail(u: GrowthUser, s: CandidateStatus, now: number) {
  const appliedAgo = u.alphaAppliedAt ? Math.floor((now - Date.parse(u.alphaAppliedAt)) / DAY) : null;
  return (
    <Stack>
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={STATUS[s].tone}>{STATUS[s].label}</Pill>
        {u.alphaPayOk != null && <Pill tone={u.alphaPayOk ? "neutral" : "warn"}>{u.alphaPayOk ? "ok with $10" : "not ok with $10"}</Pill>}
        {appliedAgo != null && s === "waiting" && <span className="text-[13px] text-ui-muted">applied {appliedAgo}d ago</span>}
      </div>
      {u.alphaAppliedAt && (
        <>
          <Answer label="What they're up to" text={u.alphaWhatsUp} />
          <Answer label="Why xyra" text={u.alphaWhy} />
        </>
      )}
      <Fields
        items={[
          { label: "Email", value: u.email },
          { label: "Joined waitlist", value: fmtDate(u.createdAt) },
          { label: "Applied", value: fmtDate(u.alphaAppliedAt) },
          { label: "Source", value: <SourceBadge source={channelOf(u.source)} label={channelLabel(u.source)} /> },
          { label: "Campaign", value: u.campaign ?? "—" },
          { label: "Referrals", value: u.rewardReferrals !== u.referralCount ? `${u.referralCount} (recount ${u.rewardReferrals})` : fmtInt(u.referralCount) },
          { label: "Ref code", value: u.refCode ?? "—", mono: true },
          { label: "Referred by", value: u.referredBy ?? "—", mono: true },
          { label: "Alpha status", value: u.alphaStatus ?? "—" },
          { label: "Invited", value: fmtDate(u.alphaInvitedAt) },
        ]}
      />
      {u.adminNotes && <Answer label="Notes" text={u.adminNotes} />}
    </Stack>
  );
}

function MoreFilters({
  filters,
  setFilters,
  sources,
  campaigns,
  alphaStatuses,
}: {
  filters: Filters;
  setFilters: (f: Filters) => void;
  sources: string[];
  campaigns: string[];
  alphaStatuses: string[] | null;
}) {
  const [open, setOpen] = useState(false);
  const active = (Object.keys(NO_FILTERS) as (keyof Filters)[]).filter((k) => filters[k] !== NO_FILTERS[k]).length;

  const set = (k: keyof Filters) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setFilters({ ...filters, [k]: k === "minRefs" ? Math.max(0, parseInt(e.target.value) || 0) : e.target.value });

  return (
    <Popover
      label="More filters"
      open={open}
      onOpenChange={setOpen}
      button={
        <>
          <SlidersHorizontal size={14} aria-hidden="true" />
          More filters
          {active > 0 && <span className="ui-num rounded bg-ui-fg px-1 text-[11px] leading-4 text-ui-surface">{active}</span>}
        </>
      }
    >
      <div className="grid grid-cols-2 gap-2.5">
        <Field className="col-span-2" label="Source">
          <Select value={filters.source} onChange={set("source")}>
            <option value="">All sources</option>
            {sources.map((s) => (
              <option key={s} value={s}>
                {channelLabel(s)}
              </option>
            ))}
          </Select>
        </Field>
        {campaigns.length > 0 && (
          <Field className="col-span-2" label="Campaign">
            <Select value={filters.campaign} onChange={set("campaign")}>
              <option value="">All campaigns</option>
              {campaigns.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {alphaStatuses && (
          <Field label="Alpha status">
            <Select value={filters.alpha} onChange={set("alpha")}>
              <option value="">Any</option>
              <option value="__none__">None</option>
              {alphaStatuses.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Min refs">
          <Input type="number" min={0} value={filters.minRefs} onChange={set("minRefs")} />
        </Field>
        <Field label="Joined from">
          <Input type="date" value={filters.from} max={filters.to || undefined} onChange={set("from")} />
        </Field>
        <Field label="Joined to">
          <Input type="date" value={filters.to} min={filters.from || undefined} onChange={set("to")} />
        </Field>
      </div>
      <div className="mt-3 flex items-center justify-between">
        <Button size="sm" variant="ghost" onClick={() => setFilters(NO_FILTERS)} disabled={active === 0}>
          Clear
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setOpen(false)}>
          Done
        </Button>
      </div>
    </Popover>
  );
}

export default function Candidates({
  users,
  now,
  initialView,
  alphaFieldsAvailable,
  applicationFieldsAvailable,
  sources,
  campaigns,
}: {
  users: GrowthUser[];
  now: number;
  initialView?: string;
  alphaFieldsAvailable: boolean;
  applicationFieldsAvailable: boolean;
  sources: string[];
  campaigns: string[];
}) {
  const [q, setQ] = useState("");
  const [view, setView] = useState<View>(VIEWS.includes(initialView as View) ? (initialView as View) : "all");
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);

  const rowsWithStatus = useMemo(() => users.map((u) => ({ u, s: candidateStatus(u) })), [users]);
  const alphaStatuses = useMemo(
    () => (alphaFieldsAvailable ? Array.from(new Set(users.map((u) => u.alphaStatus).filter((s): s is string => !!s))).sort() : null),
    [users, alphaFieldsAvailable],
  );

  // Everything except the segment, so the segment counts reflect the other filters.
  const base = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const f = filters;
    return rowsWithStatus.filter(({ u }) => {
      if (needle && !`${u.name ?? ""} ${u.email} ${u.refCode ?? ""}`.toLowerCase().includes(needle)) return false;
      if (f.minRefs > 0 && u.referralCount < f.minRefs) return false;
      if (f.source && u.source !== f.source) return false;
      if (f.campaign && u.campaign !== f.campaign) return false;
      if (f.from && u.createdAt.slice(0, 10) < f.from) return false;
      if (f.to && u.createdAt.slice(0, 10) > f.to) return false;
      if (f.alpha === "__none__" && u.alphaStatus) return false;
      if (f.alpha && f.alpha !== "__none__" && u.alphaStatus !== f.alpha) return false;
      return true;
    });
  }, [rowsWithStatus, q, filters]);

  const shown = useMemo(() => base.filter(({ u, s }) => inView(u, s, view)), [base, view]);
  const counts = useMemo(() => Object.fromEntries(VIEWS.map((v) => [v, base.filter(({ u, s }) => inView(u, s, v)).length])) as Record<View, number>, [base]);
  const views = VIEWS.filter((v) => applicationFieldsAvailable || (v !== "applied" && v !== "waiting"));

  const picked = useMemo(() => users.filter((u) => selected.has(u.email)), [users, selected]);

  async function copyEmails() {
    try {
      await navigator.clipboard.writeText(picked.map((u) => u.email).join(", "));
      setMsg(`Copied ${picked.length} email${picked.length === 1 ? "" : "s"}`);
    } catch {
      setMsg("Clipboard blocked: use CSV instead");
    }
  }

  function exportCsv() {
    const list = picked.length > 0 ? picked : shown.map(({ u }) => u);
    const header = ["name", "email", "ref_code", "referral_count", "reward_referrals", "source", "campaign", "signup_date", "alpha_status", "applied_date", "pay_ok", "whats_up", "why"];
    const body = list.map((u) =>
      [
        u.name, u.email, u.refCode, u.referralCount, u.rewardReferrals, u.source, u.campaign, u.createdAt.slice(0, 10), u.alphaStatus,
        u.alphaAppliedAt?.slice(0, 10), u.alphaPayOk === null ? "" : u.alphaPayOk ? "yes" : "no", u.alphaWhatsUp, u.alphaWhy,
      ].map(csvCell).join(","),
    );
    const blob = new Blob([[header.join(","), ...body].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `xyra-waitlist-${picked.length > 0 ? "selected" : view}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setMsg(`Exported ${list.length} row${list.length === 1 ? "" : "s"}`);
  }

  function emailSelected() {
    try {
      sessionStorage.setItem(RECIPIENTS_KEY, JSON.stringify(picked.map((u) => ({ name: u.name, email: u.email, refCode: u.refCode }))));
      window.location.href = "/admin/growth/email";
    } catch {
      setMsg("Couldn't stage recipients (storage blocked): use CSV instead");
    }
  }

  const columns: Column[] = [
    { key: "who", header: "Person", sortable: true },
    { key: "status", header: "Status", sortable: true },
    ...(applicationFieldsAvailable ? [{ key: "applied", header: "Applied", numeric: true, sortable: true, hideBelow: "sm" } as Column] : []),
    { key: "refs", header: "Refs", numeric: true, sortable: true },
    { key: "source", header: "Source", sortable: true, hideBelow: "md" },
    { key: "joined", header: "Joined", numeric: true, sortable: true, hideBelow: "lg" },
  ];

  const rows: Row[] = shown.map(({ u, s }) => {
    return {
      id: u.email,
      muted: s === "declined",
      selectLabel: `Select ${u.name || u.email}`,
      cells: {
        who: <CellStack primary={u.name || u.email} secondary={u.name ? u.email : undefined} />,
        status: <Pill tone={STATUS[s].tone}>{STATUS[s].label}</Pill>,
        applied: u.alphaAppliedAt ? fmtDate(u.alphaAppliedAt) : null,
        refs: u.referralCount ? fmtInt(u.referralCount) : <span className="text-ui-muted">0</span>,
        source: <SourceBadge source={channelOf(u.source)} label={channelLabel(u.source)} />,
        joined: fmtDate(u.createdAt),
      },
      sort: {
        who: u.name || u.email,
        status: STATUS[s].rank,
        applied: u.alphaAppliedAt ? Date.parse(u.alphaAppliedAt) : null,
        refs: u.referralCount,
        source: u.source,
        joined: Date.parse(u.createdAt),
      },
      detail: detail(u, s, now),
      detailTitle: u.name || u.email,
      detailSubtitle: u.name ? u.email : "Waitlist",
    };
  });

  const defaultSort = view === "waiting" || view === "applied" ? { key: "applied", dir: "asc" as const } : view === "referrers" ? { key: "refs", dir: "desc" as const } : { key: "joined", dir: "desc" as const };

  return (
    <Section id="candidates" title="Candidates" info="Click a row for their /apply answers. Selections stay while you change filters." aside={`${fmtInt(shown.length)} shown`} flush>
      <div className="flex flex-wrap items-center gap-2 px-4 pb-2 sm:px-5">
        <label className="relative min-w-[180px] flex-1">
          <span className="sr-only">Search name, email or ref code</span>
          <Search size={14} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-ui-muted" aria-hidden="true" />
          <Input type="search" className="w-full pl-7" placeholder="Search name, email, ref code" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <Segmented<View> label="Show" options={views.map((v) => ({ value: v, label: VIEW_LABEL[v], count: counts[v] }))} value={view} onChange={setView} />
        <MoreFilters filters={filters} setFilters={setFilters} sources={sources} campaigns={campaigns} alphaStatuses={alphaStatuses} />
      </div>

      <div className="flex min-h-[40px] flex-wrap items-center gap-x-2 gap-y-1 border-t border-ui-line bg-ui-sunken/50 px-4 py-1.5 sm:px-5">
        {selected.size > 0 ? (
          <>
            <span className="ui-num text-[13px] font-medium text-ui-fg">{selected.size} selected</span>
            <Button size="sm" variant="ghost" onClick={() => { setSelected(new Set()); setMsg(null); }}>
              Clear
            </Button>
            <span className="flex-1" />
            <Button size="sm" variant="ghost" onClick={copyEmails}>
              Copy emails
            </Button>
            <Button size="sm" variant="ghost" onClick={exportCsv}>
              Export CSV
            </Button>
            <Button size="sm" variant="primary" onClick={emailSelected}>
              Email {selected.size} →
            </Button>
          </>
        ) : (
          <>
            <span className="text-[13px] text-ui-muted">Tick people to copy, export or email them</span>
            <span className="flex-1" />
            <Button size="sm" variant="ghost" onClick={exportCsv} disabled={shown.length === 0}>
              Export CSV
            </Button>
          </>
        )}
        <StatusLine status={msg ? { tone: "info", text: msg } : null} className="w-full sm:w-auto" />
      </div>

      <DataTable
        key={view}
        columns={columns}
        rows={rows}
        defaultSort={defaultSort}
        limit={25}
        empty={view === "waiting" ? "Nobody waiting: every applicant has been invited" : "Nobody matches these filters"}
        caption="Waitlist candidates"
        selection={{
          selected,
          onChange: (next) => {
            setSelected(next);
            setMsg(null);
          },
        }}
      />
    </Section>
  );
}
