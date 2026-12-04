import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { fetchAll } from "@/lib/fetchAll";
import { cached } from "@/lib/ttlCache";
import { isMissingTableError } from "@/lib/hiddenPeople";
import { isBrexConfigured } from "@/lib/brexAdmin";
import { isStripeConfigured } from "@/lib/stripeAdmin";
import { BAL_TABLE, RULES_TABLE, RUNS_TABLE, TX_TABLE } from "@/lib/financeSync";
import { dayKey } from "../_ui/format";
import { fetchRevenueData } from "../revenue/data";
import { fetchUsersData } from "../users/data";
import { activeBuckets, dayNum } from "../users/actives";
import { buildFinance, lastMonths, type BalanceRow, type FinanceLoad, type RangeKey, type SyncRun, type TxRow } from "./reduce";

export * from "./reduce";

// Loads the Finance tab's inputs: spending and cash from the site finance_*
// tables (filled from Brex by src/lib/financeSync.ts), revenue and MRR from
// Stripe (the Revenue tab's reader), active people from the Users tab's reader
// so "active" means the same thing on every tab. The math is in reduce.ts.

/** Stripe's 12-month revenue + MRR, cached like the Revenue tab. */
function stripeSide() {
  return cached("finance:stripe", 5 * 60_000, async () => {
    const r = await fetchRevenueData("365");
    if (!r) return null;
    return { mrr: r.mrr, monthly: new Map(r.monthly.map((m) => [m.month, m.net])) };
  });
}

/** People active per calendar month (the Users tab's definition: by hand or through their AI). */
function activeByMonth(fromMonth: string) {
  return cached(`finance:active:${fromMonth}`, 10 * 60_000, async () => {
    const users = await fetchUsersData();
    if (!users) return null;
    const act = users.overview.activity;
    const from = Math.max(0, dayNum(act.start, `${fromMonth}-01`));
    const out = new Map<string, number>();
    for (const b of activeBuckets(act, from, act.today, "month")) out.set(b.from.slice(0, 7), b.app + b.ai + b.both);
    return out;
  });
}

export async function fetchFinanceData(range: RangeKey): Promise<FinanceLoad> {
  if (!isBrexConfigured) return { state: "not-connected" };
  const db = supabaseAdmin;
  if (!db) return { state: "setup" };

  const runRes = await db.from(RUNS_TABLE).select("started_at, finished_at, ok, error, trigger, fetched, upserted").order("started_at", { ascending: false }).limit(1);
  if (runRes.error) {
    if (isMissingTableError(runRes.error)) return { state: "setup" };
    throw new Error(runRes.error.message);
  }
  const now = Date.now();
  const today = dayKey(now);
  const warnings: string[] = [];

  const [rows, balances, rules, stripe, actives] = await Promise.all([
    fetchAll<TxRow>(
      (f, t) =>
        db
          .from(TX_TABLE)
          .select("id, source, brex_type, posted_on, spend_cents, currency, description, merchant_raw, mcc, vendor, category, kind, category_locked, expense_id")
          .order("posted_on", { ascending: false })
          .order("id")
          .range(f, t),
      TX_TABLE,
    ),
    fetchAll<BalanceRow>((f, t) => db.from(BAL_TABLE).select("day, kind, current_cents, currency").order("day", { ascending: true }).order("account_id").range(f, t), BAL_TABLE),
    db.from(RULES_TABLE).select("pattern, vendor, category").order("created_at", { ascending: false }).then((r) => r.data ?? []),
    isStripeConfigured ? stripeSide().catch((e) => (warnings.push(`Stripe: ${e instanceof Error ? e.message : String(e)}`), null)) : Promise.resolve(null),
    activeByMonth(lastMonths(today)[0]).catch(() => null),
  ]);

  const r0 = runRes.data?.[0];
  const lastRun: SyncRun | null = r0
    ? { startedAt: r0.started_at, finishedAt: r0.finished_at, ok: r0.ok, error: r0.error, trigger: r0.trigger, fetched: r0.fetched, upserted: r0.upserted }
    : null;

  return {
    state: "ok",
    data: buildFinance({ now, today, range, rows, balances, rules, stripe, stripeConfigured: isStripeConfigured, actives, lastRun, warnings }),
  };
}
