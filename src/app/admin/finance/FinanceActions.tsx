"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, Select, StatusLine, type Status } from "../_ui";
import { CATEGORIES } from "@/lib/financeRules";

// Finance tab writes: recategorize a charge (one, or every charge from that
// vendor via a rule), remove a rule, and Sync now. Routes live under /admin so
// the admin cookie goes with them.

const CATEGORIZE_API = "/admin/finance/categorize";
const SYNC_API = "/admin/finance/sync";

async function call(url: string, method: "POST" | "DELETE", body: unknown): Promise<{ err: string | null; json: Record<string, unknown> }> {
  try {
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.ok) return { err: null, json };
    const errors = Array.isArray(json.errors) ? (json.errors as string[]).join(" · ") : null;
    return { err: (json.error as string | undefined) ?? errors ?? `Failed (${res.status})`, json };
  } catch (e) {
    return { err: String(e), json: {} };
  }
}

const GROUPS = [
  { label: "Scales with users (Infra + AI)", kind: "cogs" },
  { label: "Spend", kind: "opex" },
  { label: "Not spend", kind: "transfer" },
  { label: "Money in", kind: "income" },
] as const;

export function Recategorize({
  id,
  vendor,
  category,
  locked,
  pattern,
}: {
  id: string;
  vendor: string;
  category: string;
  locked: boolean;
  pattern: string;
}) {
  const router = useRouter();
  const [cat, setCat] = useState(category);
  const [name, setName] = useState(vendor);
  const [match, setMatch] = useState(pattern);
  const [everyCharge, setEveryCharge] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);

  const save = async () => {
    setBusy(true);
    const { err, json } = await call(CATEGORIZE_API, "POST", { id, category: cat, vendor: name, ...(everyCharge ? { pattern: match } : {}) });
    setBusy(false);
    const changed = typeof json.changed === "number" ? json.changed : 0;
    setStatus(
      err
        ? { tone: "bad", text: err }
        : { tone: "good", text: everyCharge ? `Rule saved: "${match}" → ${cat}${changed ? ` (${changed} other charge${changed === 1 ? "" : "s"} moved)` : ""}` : `Saved. Syncs keep this one as ${cat}` },
    );
    if (!err) router.refresh();
  };

  const unlock = async () => {
    setBusy(true);
    const { err } = await call(CATEGORIZE_API, "POST", { id, unlock: true });
    setBusy(false);
    setStatus(err ? { tone: "bad", text: err } : { tone: "good", text: "Back to the vendor rules" });
    if (!err) router.refresh();
  };

  return (
    <div className="space-y-3 border-t border-ui-line pt-3">
      <p className="text-[13px] font-medium text-ui-fg">Recategorize</p>
      <Field label="Category" htmlFor={`cat-${id}`}>
        <Select id={`cat-${id}`} value={cat} onChange={(e) => setCat(e.target.value)}>
          {GROUPS.map((g) => (
            <optgroup key={g.kind} label={g.label}>
              {CATEGORIES.filter((c) => c.kind === g.kind).map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                  {c.hint ? ` · ${c.hint}` : ""}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
      </Field>
      <Field label="Vendor" htmlFor={`vendor-${id}`}>
        <Input id={`vendor-${id}`} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
      </Field>
      <label className="flex items-center gap-2 text-[13px] text-ui-fg-2">
        <input type="checkbox" checked={everyCharge} onChange={(e) => setEveryCharge(e.target.checked)} />
        Every charge whose description has
      </label>
      {everyCharge && (
        <Field label="Match text" info="Lowercase text from the Brex descriptor. Matched as a whole word, so 'aws' won't catch 'lawson'." htmlFor={`match-${id}`}>
          <Input id={`match-${id}`} value={match} onChange={(e) => setMatch(e.target.value.toLowerCase())} maxLength={60} />
        </Field>
      )}
      <div className="flex items-center gap-2">
        <Button variant="primary" size="sm" disabled={busy || !name.trim() || (everyCharge && match.trim().length < 2)} onClick={save}>
          {busy ? "Saving…" : "Save"}
        </Button>
        {locked && (
          <Button variant="ghost" size="sm" disabled={busy} onClick={unlock}>
            Use vendor rules again
          </Button>
        )}
      </div>
      <StatusLine status={status} />
    </div>
  );
}

export function RemoveRule({ pattern }: { pattern: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        variant="ghost"
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const r = await call(CATEGORIZE_API, "DELETE", { pattern });
          setBusy(false);
          setErr(r.err);
          if (!r.err) router.refresh();
        }}
      >
        {busy ? "Removing…" : "Remove"}
      </Button>
      {err && <span className="text-[12px] text-ui-bad">{err}</span>}
    </span>
  );
}

export function SyncNow({ label = "Sync now", full = false }: { label?: string; full?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        variant="secondary"
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setStatus({ tone: "info", text: "Reading Brex…" });
          const { err, json } = await call(SYNC_API, "POST", { full });
          setBusy(false);
          setStatus(err ? { tone: "bad", text: err } : { tone: "good", text: `Synced ${json.fetched ?? 0} transactions` });
          router.refresh();
        }}
      >
        {busy ? "Syncing…" : label}
      </Button>
      <StatusLine status={status} />
    </span>
  );
}
