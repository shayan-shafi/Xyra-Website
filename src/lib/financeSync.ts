import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { fetchAll } from "@/lib/fetchAll";
import { brex, isBrexConfigured, type BrexCardTxn, type BrexCashTxn } from "@/lib/brexAdmin";
import { classify, isCategory, spendOf, type VendorRule } from "@/lib/financeRules";
import { dayKey } from "@/app/admin/_ui/format";

// Brex → site Supabase (finance_* tables, supabase/migrations/2026-12-04-admin-finance.sql).
// Run daily by /api/cron/finance-sync and by the Finance tab's "Sync now".
//
// First run backfills everything Brex returns. Later runs re-read from 7 days
// before the newest posted row (Brex says settled rows can land late) and
// upsert on the Brex id, so running twice never duplicates anything. Rows
// recategorized by hand (category_locked) keep their category.

export const TX_TABLE = "finance_transactions";
export const RULES_TABLE = "finance_vendor_rules";
export const BAL_TABLE = "finance_balances";
export const RUNS_TABLE = "finance_sync_runs";

const LOOKBACK_DAYS = 7;
const CHUNK = 500;

export type SyncResult = { ok: boolean; fetched: number; upserted: number; since: string | null; errors: string[] };

type TxRow = {
  id: string;
  source: "card" | "cash";
  account_id: string | null;
  brex_type: string | null;
  posted_on: string;
  initiated_on: string | null;
  amount_cents: number;
  spend_cents: number;
  currency: string;
  description: string;
  merchant_raw: string | null;
  mcc: string | null;
  card_id: string | null;
  expense_id: string | null;
  vendor: string;
  category: string;
  kind: string;
  raw: unknown;
  synced_at: string;
};

export async function loadAdminRules(): Promise<VendorRule[]> {
  if (!supabaseAdmin) return [];
  const { data, error } = await supabaseAdmin.from(RULES_TABLE).select("pattern, vendor, category").order("created_at", { ascending: false });
  if (error) return [];
  return (data ?? []).filter((r) => isCategory(r.category)).map((r) => ({ pattern: String(r.pattern), vendor: String(r.vendor), category: r.category }));
}

const date = (s: string | null | undefined) => (s ? s.slice(0, 10) : null);

function cardRow(t: BrexCardTxn, rules: VendorRule[], now: string): TxRow {
  const amount = Number(t.amount?.amount ?? 0);
  const spend = spendOf("card", t.type, amount);
  const c = classify({ source: "card", brexType: t.type ?? null, spend, merchantRaw: t.merchant?.raw_descriptor ?? null, description: t.description }, rules);
  return {
    id: t.id,
    source: "card",
    account_id: null,
    brex_type: t.type ?? null,
    posted_on: date(t.posted_at_date) ?? date(t.initiated_at_date)!,
    initiated_on: date(t.initiated_at_date),
    amount_cents: amount,
    spend_cents: spend,
    currency: (t.amount?.currency ?? "USD").toUpperCase(),
    description: t.description ?? "",
    merchant_raw: t.merchant?.raw_descriptor ?? null,
    mcc: t.merchant?.mcc ?? null,
    card_id: t.card_id ?? null,
    expense_id: t.expense_id ?? null,
    vendor: c.vendor,
    category: c.category,
    kind: c.kind,
    raw: t,
    synced_at: now,
  };
}

function cashRow(t: BrexCashTxn, accountId: string, rules: VendorRule[], now: string): TxRow {
  const amount = Number(t.amount?.amount ?? 0);
  const spend = spendOf("cash", t.type, amount);
  const c = classify({ source: "cash", brexType: t.type ?? null, spend, merchantRaw: null, description: t.description }, rules);
  return {
    id: t.id,
    source: "cash",
    account_id: accountId,
    brex_type: t.type ?? null,
    posted_on: date(t.posted_at_date) ?? date(t.initiated_at_date)!,
    initiated_on: date(t.initiated_at_date),
    amount_cents: amount,
    spend_cents: spend,
    currency: (t.amount?.currency ?? "USD").toUpperCase(),
    description: t.description ?? "",
    merchant_raw: null,
    mcc: null,
    card_id: null,
    expense_id: null,
    vendor: c.vendor,
    category: c.category,
    kind: c.kind,
    raw: t,
    synced_at: now,
  };
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function syncBrex(trigger: "cron" | "manual", opts: { full?: boolean } = {}): Promise<SyncResult> {
  const result: SyncResult = { ok: false, fetched: 0, upserted: 0, since: null, errors: [] };
  if (!isBrexConfigured) return { ...result, errors: ["BREX_API_TOKEN is not set."] };
  const db = supabaseAdmin;
  if (!db) return { ...result, errors: ["SUPABASE_SERVICE_ROLE_KEY is not set."] };

  const run = await db.from(RUNS_TABLE).insert({ trigger }).select("id").single();
  if (run.error) return { ...result, errors: [`Couldn't start a sync run (has the finance migration been run?): ${run.error.message}`] };
  const runId = run.data.id as number;
  const now = new Date().toISOString();

  try {
    // Where to start reading.
    if (!opts.full) {
      const last = await db.from(TX_TABLE).select("posted_on").order("posted_on", { ascending: false }).limit(1);
      const newest = last.data?.[0]?.posted_on as string | undefined;
      if (newest) result.since = new Date(Date.parse(`${newest}T00:00:00Z`) - LOOKBACK_DAYS * 86_400_000).toISOString().slice(0, 10);
    }
    const sinceTs = result.since ? `${result.since}T00:00:00Z` : undefined;

    const [rules, cashAccounts, cardAccounts] = await Promise.all([
      loadAdminRules(),
      brex.cashAccounts().catch((e) => { result.errors.push(msg(e)); return []; }),
      brex.cardAccounts().catch((e) => { result.errors.push(msg(e)); return []; }),
    ]);

    // Transactions.
    const rows: TxRow[] = [];
    try {
      const card = await brex.cardTransactions(sinceTs);
      if (card.truncated) result.errors.push("More than 10,000 card transactions in one sync: the rest come next run.");
      rows.push(...card.rows.map((t) => cardRow(t, rules, now)));
    } catch (e) {
      result.errors.push(msg(e));
    }
    for (const acct of cashAccounts) {
      try {
        const cash = await brex.cashTransactions(acct.id, sinceTs);
        rows.push(...cash.rows.map((t) => cashRow(t, acct.id, rules, now)));
      } catch (e) {
        result.errors.push(msg(e));
      }
    }
    result.fetched = rows.length;

    // Upsert; hand-set categories survive.
    const locked = new Set(
      (await fetchAll<{ id: string }>((f, t) => db.from(TX_TABLE).select("id").eq("category_locked", true).order("id").range(f, t), TX_TABLE)).map((r) => r.id),
    );
    const free = rows.filter((r) => !locked.has(r.id));
    const kept = rows.filter((r) => locked.has(r.id)).map(({ vendor: _v, category: _c, kind: _k, ...rest }) => rest);
    for (const batch of [free, kept]) {
      for (let i = 0; i < batch.length; i += CHUNK) {
        const { error } = await db.from(TX_TABLE).upsert(batch.slice(i, i + CHUNK), { onConflict: "id" });
        if (error) throw new Error(`Saving transactions: ${error.message}`);
        result.upserted += Math.min(CHUNK, batch.length - i);
      }
    }

    // Today's balances.
    const day = dayKey(Date.now());
    const balances = [
      ...cashAccounts.map((a) => ({
        day,
        account_id: a.id,
        kind: "cash",
        name: a.name ?? "Cash",
        current_cents: Number(a.current_balance?.amount ?? 0),
        available_cents: a.available_balance ? Number(a.available_balance.amount) : null,
        limit_cents: null,
        currency: (a.current_balance?.currency ?? "USD").toUpperCase(),
      })),
      ...cardAccounts.map((a) => ({
        day,
        account_id: a.id,
        kind: "card",
        name: "Brex card",
        current_cents: Number(a.current_balance?.amount ?? 0),
        available_cents: a.available_balance ? Number(a.available_balance.amount) : null,
        limit_cents: a.account_limit ? Number(a.account_limit.amount) : null,
        currency: (a.current_balance?.currency ?? "USD").toUpperCase(),
      })),
    ];
    if (balances.length) {
      const { error } = await db.from(BAL_TABLE).upsert(balances, { onConflict: "day,account_id" });
      if (error) result.errors.push(`Saving balances: ${error.message}`);
    }

    result.ok = result.errors.length === 0;
  } catch (e) {
    result.errors.push(msg(e));
  }

  await db
    .from(RUNS_TABLE)
    .update({ finished_at: new Date().toISOString(), ok: result.ok, error: result.errors.join(" · ") || null, fetched: result.fetched, upserted: result.upserted, since: result.since })
    .eq("id", runId);
  return result;
}

/**
 * Re-runs the rules over every row not set by hand (after a rule is added or
 * removed). Updates only rows whose vendor/category changed, grouped so it's a
 * handful of writes, not one per row.
 */
export async function reapplyRules(): Promise<number> {
  const db = supabaseAdmin;
  if (!db) return 0;
  const rules = await loadAdminRules();
  const rows = await fetchAll<{ id: string; source: "card" | "cash"; brex_type: string | null; spend_cents: number; merchant_raw: string | null; description: string; vendor: string; category: string }>(
    (f, t) => db.from(TX_TABLE).select("id, source, brex_type, spend_cents, merchant_raw, description, vendor, category").eq("category_locked", false).order("id").range(f, t),
    TX_TABLE,
  );
  const groups = new Map<string, { vendor: string; category: string; kind: string; ids: string[] }>();
  for (const r of rows) {
    const c = classify({ source: r.source, brexType: r.brex_type, spend: Number(r.spend_cents), merchantRaw: r.merchant_raw, description: r.description }, rules);
    if (c.vendor === r.vendor && c.category === r.category) continue;
    const k = `${c.vendor}\u0000${c.category}`;
    const g = groups.get(k) ?? { vendor: c.vendor, category: c.category, kind: c.kind, ids: [] };
    g.ids.push(r.id);
    groups.set(k, g);
  }
  let changed = 0;
  for (const g of Array.from(groups.values())) {
    for (let i = 0; i < g.ids.length; i += CHUNK) {
      const ids = g.ids.slice(i, i + CHUNK);
      const { error } = await db.from(TX_TABLE).update({ vendor: g.vendor, category: g.category, kind: g.kind }).in("id", ids);
      if (!error) changed += ids.length;
    }
  }
  return changed;
}
