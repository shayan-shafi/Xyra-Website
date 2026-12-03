"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  Button,
  CellStack,
  DataTable,
  EmptyState,
  Fields,
  Input,
  Pill,
  Section,
  Skeleton,
  Stack,
  StatusLine,
  fmtDate,
  fmtDateTime,
  fmtInt,
  type Column,
  type Row,
} from "../../_ui";
import type { RecentRun } from "./data";

// "Sent": every send from Email Ops (row → drawer with who got it), and a
// lookup of everything we ever sent one person. Read-only: both call
// GET /admin/growth/email/history, which only reads the send log.

const HISTORY = "/admin/growth/email/history";

type RunRecipient = { email: string; status: string; at: string | null; excluded: boolean };
type PersonSend = { email: string; status: string; at: string | null; subject: string; campaignKey: string; runId: number | null };

function statusPill(status: string) {
  return status === "sent" ? <Pill tone="good">sent</Pill> : status === "pending" ? <Pill tone="warn">pending</Pill> : <Pill tone="bad">{status}</Pill>;
}

function deliveredText(r: RecentRun) {
  if (r.sent == null) return "—";
  return r.failed ? `${fmtInt(r.sent)} of ${fmtInt(r.count)}` : fmtInt(r.sent);
}

/** Who one send reached. Loads when the drawer opens. */
function RunRecipients({ runId }: { runId: number }) {
  const [rows, setRows] = useState<RunRecipient[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    let live = true;
    fetch(`${HISTORY}?run=${runId}`)
      .then(async (res) => {
        const json = await res.json();
        if (!live) return;
        if (!res.ok) setError(json.error ?? `Couldn't load (${res.status})`);
        else setRows(json.recipients as RunRecipient[]);
      })
      .catch((e) => live && setError(String(e)));
    return () => {
      live = false;
    };
  }, [runId]);

  if (error) return <StatusLine status={{ tone: "bad", text: error }} />;
  if (!rows)
    return (
      <div className="flex flex-col gap-1.5" role="status" aria-label="Loading recipients">
        <Skeleton className="h-5" />
        <Skeleton className="h-5" />
        <Skeleton className="h-5" />
      </div>
    );
  if (rows.length === 0) return <p className="text-[13px] text-ui-muted">No one is logged for this send.</p>;

  const q = filter.trim().toLowerCase();
  const shown = q ? rows.filter((r) => r.email.includes(q)) : rows;
  return (
    <div className="flex flex-col gap-2">
      {rows.length > 8 && (
        <Input size="sm" type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter addresses" aria-label="Filter recipients" />
      )}
      <ul className="max-h-[50vh] overflow-y-auto rounded-md border border-ui-line text-[13px]" data-lenis-prevent tabIndex={0} aria-label="Recipients">
        {shown.map((r) => (
          <li key={r.email} className="flex items-center justify-between gap-3 border-b border-ui-line px-2.5 py-1 last:border-b-0">
            <span className="min-w-0 truncate font-mono text-[12px] text-ui-fg-2">
              {r.email}
              {r.excluded && <span className="ml-1.5 font-sans text-[11px] text-ui-muted">team/test/hidden</span>}
            </span>
            {statusPill(r.status)}
          </li>
        ))}
      </ul>
      <p className="text-[12px] text-ui-muted">
        {fmtInt(shown.length)} of {fmtInt(rows.length)} logged
      </p>
    </div>
  );
}

function RunDetail({ r, templateName, canRetry }: { r: RecentRun; templateName: string; canRetry: boolean }) {
  return (
    <Stack>
      <div className="flex items-center gap-2">
        {r.failed ? <Pill tone="bad">{r.failed} didn&apos;t get it</Pill> : r.sent != null ? <Pill tone="good">all delivered</Pill> : <Pill>unknown</Pill>}
        <span className="ui-num text-[20px] font-semibold">{fmtInt(r.count)}</span>
        <span className="text-[13px] text-ui-muted">people</span>
      </div>
      <Fields
        items={[
          { label: "Sent", value: fmtDateTime(r.at) },
          { label: "Template", value: templateName },
          { label: "Delivered to Resend", value: r.sent == null ? "—" : fmtInt(r.sent) },
          { label: "Unconfirmed", value: r.pending == null ? "—" : fmtInt(r.pending) },
          { label: "Didn't get it", value: r.failed == null ? "—" : fmtInt(r.failed) },
          { label: "Campaign key", value: r.campaignKey, mono: true },
        ]}
      />
      {!!r.failed && (
        <p className="text-[13px] text-ui-fg-2">Rejected by Resend, or the run stopped early. They aren&apos;t in the list below.</p>
      )}
      {!!r.failed && canRetry && (
        <Link href={`?retry=${encodeURIComponent(r.campaignKey)}#who`} className="text-[13px] font-medium text-ui-accent-text hover:underline">
          Retry with this campaign key →
        </Link>
      )}
      <h3 className="mt-1 text-[13px] font-semibold text-ui-fg">Who got it</h3>
      <RunRecipients runId={r.id} />
    </Stack>
  );
}

/** Search an address: every email we sent them, newest first. */
function PersonLookup() {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ q: string; sends: PersonSend[]; truncated: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const look = useCallback(async () => {
    const needle = q.trim();
    if (needle.length < 3) {
      setError("Type at least 3 characters");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${HISTORY}?email=${encodeURIComponent(needle)}`);
      const json = await res.json();
      if (!res.ok) setError(json.error ?? `Lookup failed (${res.status})`);
      else setResult({ q: needle, sends: json.sends as PersonSend[], truncated: !!json.truncated });
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }, [q]);

  const people = result ? new Set(result.sends.map((s) => s.email)).size : 0;
  let body: ReactNode = null;
  if (result && result.sends.length === 0) body = <p className="text-[13px] text-ui-fg-2">Nothing sent to “{result.q}” from here.</p>;
  else if (result)
    body = (
      <ul className="max-h-72 overflow-y-auto rounded-md border border-ui-line text-[13px]" data-lenis-prevent tabIndex={0} aria-label="Emails sent">
        {result.sends.map((s, i) => (
          <li key={`${s.email}-${s.campaignKey}-${i}`} className="flex items-center gap-3 border-b border-ui-line px-2.5 py-1.5 last:border-b-0">
            <span className="w-[5.5rem] shrink-0 whitespace-nowrap text-ui-fg-2">{s.at ? fmtDate(s.at) : "—"}</span>
            <span className="min-w-0 flex-1">
              <CellStack primary={s.subject || s.campaignKey} secondary={people > 1 ? <span className="font-mono text-[11px]">{s.email}</span> : undefined} />
            </span>
            {statusPill(s.status)}
          </li>
        ))}
      </ul>
    );

  return (
    <div className="flex flex-col gap-2">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void look();
        }}
      >
        <Input
          size="sm"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="name@gmail.com"
          aria-label="Look up an email address"
          className="w-auto min-w-[180px] flex-1 sm:max-w-[320px]"
        />
        <Button size="sm" type="submit" disabled={busy}>
          {busy ? "Looking…" : "Look up"}
        </Button>
        {result && result.sends.length > 0 && (
          <span className="text-[12px] text-ui-muted">
            {fmtInt(result.sends.length)} email{result.sends.length === 1 ? "" : "s"}
            {people > 1 ? ` to ${people} addresses` : ""}
            {result.truncated ? " (first 500)" : ""}
          </span>
        )}
      </form>
      <StatusLine status={error ? { tone: "bad", text: error } : null} />
      {body}
    </div>
  );
}

export function SentHistory({
  runs,
  logged,
  error,
  templateName,
  canRetry,
}: {
  runs: RecentRun[];
  logged: number | null;
  error: string | null;
  templateName: (id: string) => string;
  canRetry: (templateId: string) => boolean;
}) {
  const cols: Column[] = [
    { key: "when", header: "When", sortable: true },
    { key: "what", header: "Email", sortable: true },
    { key: "count", header: "People", numeric: true, sortable: true },
    { key: "delivered", header: "Delivered", numeric: true, sortable: true, hideBelow: "sm" },
  ];
  const rows: Row[] = runs.map((r) => ({
    id: String(r.id),
    cells: {
      when: <span className="whitespace-nowrap text-ui-fg-2">{fmtDate(r.at)}</span>,
      what: <CellStack primary={r.subject || "—"} secondary={<span className="font-mono text-[11px]">{r.campaignKey}</span>} />,
      count: fmtInt(r.count),
      delivered: r.failed ? <span className="text-ui-bad">{deliveredText(r)}</span> : deliveredText(r),
    },
    sort: { when: r.at, what: r.subject, count: r.count, delivered: r.sent ?? -1 },
    detail: <RunDetail r={r} templateName={templateName(r.templateId)} canRetry={canRetry(r.templateId)} />,
    detailTitle: r.subject || r.campaignKey,
    detailSubtitle: fmtDateTime(r.at),
  }));

  return (
    <Section
      id="sent"
      title="Sent"
      info="Every real send from Email Ops, from the send log. Tests aren't logged."
      aside={runs.length ? `${fmtInt(runs.length)} sends${logged != null ? ` · ${fmtInt(logged)} emails` : ""}` : null}
      flush
    >
      <div className="px-4 pb-3 sm:px-5">
        <PersonLookup />
      </div>
      {error ? (
        <div className="px-4 pb-4 sm:px-5">
          <StatusLine status={{ tone: "bad", text: `Couldn't read the send log: ${error}` }} />
        </div>
      ) : runs.length === 0 ? (
        <div className="px-4 pb-4 sm:px-5">
          <EmptyState compact title="Nothing sent from here yet" />
        </div>
      ) : (
        <DataTable columns={cols} rows={rows} defaultSort={{ key: "when", dir: "desc" }} limit={10} caption="Sent" />
      )}
    </Section>
  );
}
