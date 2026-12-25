"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Input, Pill, Section, StatusLine, fmtDate, fmtInt, type Status } from "../../_ui";
import type { OptOut } from "@/lib/emailOptOuts";

// "Opted out": everyone Email Ops will never email, and a box to add someone
// who replied "stop". The send route checks this list itself on every send.

const API = "/admin/growth/email/opt-outs";
const WHY: Record<OptOut["reason"], string> = { unsubscribed: "unsubscribed", complained: "marked as spam", bounced: "bounced", manual: "added by hand" };

export function OptOuts() {
  const [rows, setRows] = useState<OptOut[] | null>(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(API);
      const json = await res.json();
      if (res.ok) setRows(json.optOuts as OptOut[]);
      else setStatus({ tone: "bad", text: json.error ?? `Couldn't load (${res.status})` });
    } catch (e) {
      setStatus({ tone: "bad", text: `Couldn't load: ${String(e)}` });
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const add = async () => {
    setBusy(true);
    try {
      const res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
      const json = await res.json();
      if (!res.ok) return setStatus({ tone: "bad", text: json.error ?? `Couldn't save (${res.status})` });
      setStatus({ tone: "good", text: `${json.email} won't be emailed again` });
      setEmail("");
      await load();
    } catch (e) {
      setStatus({ tone: "bad", text: `Couldn't save: ${String(e)}` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section id="opted-out" title="Opted out" info="Unsubscribed, marked us as spam, or their address bounced. Every send skips them." aside={rows ? fmtInt(rows.length) : null}>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <Input size="sm" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Someone who replied “stop”" aria-label="Address to opt out" className="max-w-xs" />
        <Button size="sm" type="submit" variant="secondary" disabled={busy || !email.trim()}>
          Never email them
        </Button>
      </form>
      <StatusLine status={status} className="mt-2" />
      {rows?.length === 0 && <p className="mt-2 text-[13px] text-ui-muted">Nobody has opted out yet.</p>}
      {!!rows?.length && (
        <ul className="mt-3 max-h-72 overflow-y-auto rounded-md border border-ui-line text-[13px]" data-lenis-prevent tabIndex={0} aria-label="Opted out">
          {rows.map((r) => (
            <li key={r.email} className="flex items-center justify-between gap-3 border-b border-ui-line px-2.5 py-1 last:border-b-0">
              <span className="min-w-0 truncate font-mono text-[12px] text-ui-fg-2">{r.email}</span>
              <span className="flex shrink-0 items-center gap-2 text-ui-muted">
                <Pill tone={r.reason === "complained" ? "bad" : undefined}>{WHY[r.reason]}</Pill>
                {fmtDate(r.at)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
