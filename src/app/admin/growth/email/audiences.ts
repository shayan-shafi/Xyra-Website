// Pure Email Ops logic: the send log by person, and the built-in audiences.
// No value imports (type-only imports are erased), so `npm test` can run it.
// The caller passes the exclusion rule in (isExcluded from
// src/lib/teamAccounts.ts with the hidden list already bound).

/** One row of email_campaign_recipients. A row exists only for a claimed send: "sent", or "pending" if the run died mid-send. */
export type SendRow = { email: string; runId: number | null; campaignKey: string; templateId: string | null; status: string; at: string | null };
/** One row of email_campaign_runs. */
export type RunInfo = { id: number; campaignKey: string; templateId: string; subject: string; count: number; at: string };

export type LastEmailed = { subject: string; campaignKey: string; at: string };

const DAY = 86_400_000;

/** The run a recipient row belongs to: by run_id, else the newest run with that campaign key. */
export function runIndex(runs: RunInfo[]) {
  const byId = new Map(runs.map((r) => [r.id, r]));
  const byKey = new Map<string, RunInfo>();
  for (const r of [...runs].sort((a, b) => a.at.localeCompare(b.at))) byKey.set(r.campaignKey, r);
  return (row: Pick<SendRow, "runId" | "campaignKey">): RunInfo | null => (row.runId != null ? byId.get(row.runId) : undefined) ?? byKey.get(row.campaignKey) ?? null;
}

/** Each person's latest delivered email (status "sent"), keyed by lowercased address. */
export function lastEmailedByEmail(rows: SendRow[], runs: RunInfo[]): Map<string, LastEmailed> {
  const runOf = runIndex(runs);
  const out = new Map<string, LastEmailed>();
  for (const row of rows) {
    if (row.status !== "sent") continue;
    const run = runOf(row);
    const at = row.at ?? run?.at ?? null;
    if (!at) continue;
    const email = row.email.trim().toLowerCase();
    const prev = out.get(email);
    if (!prev || at > prev.at) out.set(email, { subject: run?.subject || row.campaignKey, campaignKey: row.campaignKey, at });
  }
  return out;
}

// ── Built-in audiences ────────────────────────────────────────────────────────

export type AudienceKey = "waitlist-no-account" | "accounts";

export const AUDIENCES: { key: AudienceKey; label: string; hint: string }[] = [
  { key: "waitlist-no-account", label: "Waitlist, never made an account", hint: "On the old waitlist, no xyra account with that email" },
  { key: "accounts", label: "Everyone with an account", hint: "Every xyra account" },
];

export const isAudienceKey = (k: unknown): k is AudienceKey => AUDIENCES.some((a) => a.key === k);

export const DEFAULT_SKIP_DAYS = 14;

export type Person = { email: string; name: string | null; userId?: string | null };

export type AudienceInput = {
  key: AudienceKey;
  accounts: Person[];
  waitlist: Person[];
  /** The rule: team, test, or hidden. Always left out. */
  excluded: (email: string, userId?: string | null) => boolean;
  /** Unsubscribed, reported us as spam, or bounced. Always left out. */
  optedOut: ReadonlySet<string>;
  /** Address check (src/lib/emailValidation.ts). */
  valid: (email: string) => boolean;
  /** Latest delivered email per lowercased address. */
  lastSent: Map<string, { at: string }>;
  /** Leave out people emailed in the last N days. null/0 = keep everyone. */
  skipDays: number | null;
  now: number;
};

export type AudienceResult = {
  members: Person[];
  counts: { base: number; excluded: number; optedOut: number; recent: number; invalid: number; members: number };
};

export function buildAudience(input: AudienceInput): AudienceResult {
  const norm = (e: string) => e.trim().toLowerCase();
  const accountEmails = new Set(input.accounts.map((a) => norm(a.email)));
  const seen = new Set<string>();
  const base: Person[] = [];
  const source = input.key === "accounts" ? input.accounts : input.waitlist.filter((w) => !accountEmails.has(norm(w.email)));
  for (const p of source) {
    const email = norm(p.email);
    if (!email || seen.has(email)) continue;
    seen.add(email);
    base.push({ ...p, email });
  }

  const cutoff = input.skipDays && input.skipDays > 0 ? input.now - input.skipDays * DAY : null;
  const counts = { base: base.length, excluded: 0, optedOut: 0, recent: 0, invalid: 0, members: 0 };
  const members: Person[] = [];
  for (const p of base) {
    if (input.excluded(p.email, p.userId ?? null)) {
      counts.excluded++;
      continue;
    }
    if (input.optedOut.has(p.email)) {
      counts.optedOut++;
      continue;
    }
    if (!input.valid(p.email)) {
      counts.invalid++;
      continue;
    }
    const last = input.lastSent.get(p.email);
    if (cutoff != null && last && new Date(last.at).getTime() >= cutoff) {
      counts.recent++;
      continue;
    }
    members.push({ email: p.email, name: p.name });
  }
  counts.members = members.length;
  return { members, counts };
}

/** Clamp a skip-days input: whole days, 0–365; anything unreadable = the default. */
export function parseSkipDays(raw: unknown): number {
  const n = typeof raw === "number" ? raw : parseInt(String(raw ?? ""), 10);
  if (!Number.isFinite(n)) return DEFAULT_SKIP_DAYS;
  return Math.min(365, Math.max(0, Math.floor(n)));
}
