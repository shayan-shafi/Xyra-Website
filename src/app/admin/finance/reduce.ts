import type { Kind } from "@/lib/financeRules";

// The Finance tab's math, pure (no I/O, type-only imports) so it runs in
// node tests and in the ?demo=1 sample. data.ts loads the inputs; this turns
// them into everything the page shows.
//
// Definitions:
//   Spend / gross burn  money out on the Brex card + cash account, minus refunds,
//                       leaving out transfers (card repayments) and money in.
//   Net burn            gross burn − Stripe net revenue (after fees + refunds).
//   Runway              cash in Brex ÷ average net burn of the last 3 full months.
//   Cost per active     Infra + AI spend in a month ÷ people active that month.
//   Gross margin        (MRR − last full month's Infra + AI) ÷ MRR.

const DAY = 86_400_000;

export const RANGES = [
  { key: "mtd", label: "This month" },
  { key: "lastmonth", label: "Last month" },
  { key: "90", label: "90 days" },
  { key: "365", label: "12 months" },
  { key: "all", label: "All time" },
] as const;
export type RangeKey = (typeof RANGES)[number]["key"];

export type FinanceTxn = {
  id: string;
  source: "card" | "cash";
  brexType: string | null;
  day: string; // posted, YYYY-MM-DD
  spend: number; // cents, money out positive
  currency: string;
  description: string;
  merchantRaw: string | null;
  mcc: string | null;
  vendor: string;
  category: string;
  kind: Kind;
  locked: boolean;
  expenseId: string | null;
};

export type MonthRow = {
  month: string; // YYYY-MM
  partial: boolean; // the current month
  byCategory: Record<string, number>;
  cogs: number;
  opex: number;
  gross: number;
  revenue: number | null;
  net: number;
  active: number | null;
};

export type VendorRow = { vendor: string; category: string; spend: number; prev: number; count: number; firstDay: string };

export type SyncRun = { startedAt: string; finishedAt: string | null; ok: boolean | null; error: string | null; trigger: string; fetched: number; upserted: number };

export type FinanceData = {
  generatedAt: number;
  range: RangeKey;
  windowStart: string;
  windowEnd: string;
  prevLabel: string | null;
  lastRun: SyncRun | null;
  hasData: boolean;
  cash: number | null;
  cashDay: string | null;
  cardOwed: number | null;
  cashSeries: { x: string; cash: number }[];
  months: MonthRow[];
  runway: { months: number | null; avgNet: number; basis: string[]; positive: boolean };
  mrr: number | null;
  stripeNote: string | null;
  costPerActive: { month: string; cogs: number; active: number; value: number } | null;
  grossMargin: { value: number; month: string; cogs: number } | null;
  window: { spend: number; cogs: number; opex: number; prevSpend: number | null; byCategory: { category: string; spend: number }[] };
  vendors: VendorRow[];
  changes: { month: string; prevMonth: string; newVendors: VendorRow[]; risers: VendorRow[] };
  uncategorized: { count: number; spend: number };
  txns: FinanceTxn[];
  rules: { pattern: string; vendor: string; category: string }[];
  warnings: string[];
};

export type FinanceLoad = { state: "not-connected" } | { state: "setup" } | { state: "ok"; data: FinanceData };

// ── helpers ──────────────────────────────────────────────────────────────────

const monthOf = (day: string) => day.slice(0, 7);
function addMonths(key: string, n: number): string {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}
function lastDayOf(month: string): string {
  return addDays(`${addMonths(month, 1)}-01`, -1);
}
const fmtMonth = (key: string) => new Date(`${key}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
export { fmtMonth };

export type TxRow = {
  id: string;
  source: "card" | "cash";
  brex_type: string | null;
  posted_on: string;
  spend_cents: number;
  currency: string;
  description: string;
  merchant_raw: string | null;
  mcc: string | null;
  vendor: string;
  category: string;
  kind: Kind;
  category_locked: boolean;
  expense_id: string | null;
};

export type BalanceRow = { day: string; kind: "cash" | "card"; current_cents: number; currency: string };
export type StripeSide = { mrr: number; monthly: Map<string, number> } | null;

export type FinanceInput = {
  now: number;
  /** Chicago YYYY-MM-DD for `now` (the caller has the formatter). */
  today: string;
  range: RangeKey;
  rows: TxRow[];
  balances: BalanceRow[];
  rules: { pattern: unknown; vendor: unknown; category: unknown }[];
  stripe: StripeSide;
  stripeConfigured: boolean;
  actives: Map<string, number> | null;
  lastRun: SyncRun | null;
  warnings: string[];
};

const UNCATEGORIZED = "Uncategorized";

export function lastMonths(today: string, n = 12): string[] {
  const thisMonth = monthOf(today);
  return Array.from({ length: n }, (_, i) => addMonths(thisMonth, i - (n - 1)));
}

export function buildFinance(input: FinanceInput): FinanceData {
  const { now, today, range, rows, balances, rules, stripe, actives, lastRun, warnings } = input;
  const thisMonth = monthOf(today);
  const months12 = lastMonths(today);

  // Dominant currency; others listed, kept out of totals.
  const curCount = new Map<string, number>();
  for (const r of rows) curCount.set(r.currency, (curCount.get(r.currency) ?? 0) + 1);
  const currency = Array.from(curCount.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "USD";
  if (curCount.size > 1) warnings.push(`Charges in ${curCount.size} currencies; totals only count ${currency}.`);

  const txns: FinanceTxn[] = rows.map((r) => ({
    id: r.id,
    source: r.source,
    brexType: r.brex_type,
    day: String(r.posted_on).slice(0, 10),
    spend: Number(r.spend_cents),
    currency: r.currency,
    description: r.description ?? "",
    merchantRaw: r.merchant_raw,
    mcc: r.mcc,
    vendor: r.vendor || "Unknown",
    category: r.category,
    kind: r.kind,
    locked: !!r.category_locked,
    expenseId: r.expense_id,
  }));
  const counted = txns.filter((t) => t.currency === currency);
  const burns = (t: FinanceTxn) => t.kind === "cogs" || t.kind === "opex";

  // Sanity check on the cash sign convention (financeRules CASH_OUTFLOW_IS_NEGATIVE).
  const suspicious = counted.filter((t) => t.source === "cash" && t.spend > 0 && /stripe/i.test(t.description) && burns(t));
  if (suspicious.length) {
    warnings.push(
      `${suspicious.length} Stripe transfer${suspicious.length === 1 ? "" : "s"} into Brex count as money out. Brex cash amounts may be read with the wrong sign (CASH_OUTFLOW_IS_NEGATIVE in src/lib/financeRules.ts): check before trusting burn.`,
    );
  }

  // ── months
  const monthRows = new Map<string, MonthRow>(
    months12.map((m) => [
      m,
      { month: m, partial: m === thisMonth, byCategory: {}, cogs: 0, opex: 0, gross: 0, revenue: stripe ? stripe.monthly.get(m) ?? 0 : null, net: 0, active: actives?.get(m) ?? null },
    ]),
  );
  for (const t of counted) {
    if (!burns(t)) continue;
    const m = monthRows.get(monthOf(t.day));
    if (!m) continue;
    m.byCategory[t.category] = (m.byCategory[t.category] ?? 0) + t.spend;
    if (t.kind === "cogs") m.cogs += t.spend;
    else m.opex += t.spend;
  }
  const earliestDay = counted.reduce((min, t) => (t.day < min ? t.day : min), today);
  for (const m of Array.from(monthRows.values())) {
    m.gross = m.cogs + m.opex;
    m.net = m.gross - (m.revenue ?? 0);
  }
  const months = Array.from(monthRows.values());
  // Full months with Brex data (the month the account opened is usually partial: skip it when we have more).
  const fullMonths = months.filter((m) => !m.partial && m.month >= monthOf(earliestDay));
  const trimmed = fullMonths.length > 1 && fullMonths[0].month === monthOf(earliestDay) && !earliestDay.endsWith("-01") ? fullMonths.slice(1) : fullMonths;
  const basisMonths = trimmed.slice(-3);
  const lastFull = basisMonths[basisMonths.length - 1] ?? null;

  // ── cash
  const cashByDay = new Map<string, number>();
  const cardByDay = new Map<string, number>();
  for (const b of balances) {
    if (b.currency !== currency) continue;
    const map = b.kind === "cash" ? cashByDay : cardByDay;
    map.set(b.day, (map.get(b.day) ?? 0) + Number(b.current_cents));
  }
  const cashDays = Array.from(cashByDay.keys()).sort();
  const cashDay = cashDays[cashDays.length - 1] ?? null;
  const cash = cashDay ? cashByDay.get(cashDay)! : null;
  const cardDays = Array.from(cardByDay.keys()).sort();
  const cardOwed = cardDays.length ? Math.abs(cardByDay.get(cardDays[cardDays.length - 1])!) : null;

  // ── runway
  const avgNet = basisMonths.length ? Math.round(basisMonths.reduce((n, m) => n + m.net, 0) / basisMonths.length) : 0;
  const positive = basisMonths.length > 0 && avgNet <= 0;
  const runway = {
    months: cash !== null && avgNet > 0 ? cash / avgNet : null,
    avgNet,
    basis: basisMonths.map((m) => fmtMonth(m.month)),
    positive,
  };

  // ── unit economics (last full month; this month if there's no full one yet)
  // Only from a full month of Brex data: a few days of spend would read as "$0 per active, 100% margin".
  const econMonth = lastFull;
  const costPerActive =
    econMonth && econMonth.active && econMonth.active > 0 ? { month: econMonth.month, cogs: econMonth.cogs, active: econMonth.active, value: Math.round(econMonth.cogs / econMonth.active) } : null;
  const grossMargin = econMonth && stripe && stripe.mrr > 0 ? { value: (stripe.mrr - econMonth.cogs) / stripe.mrr, month: econMonth.month, cogs: econMonth.cogs } : null;

  // ── window
  const lastMonth = addMonths(thisMonth, -1);
  let windowStart: string;
  let windowEnd = today;
  let prevStart: string | null = null;
  let prevEnd: string | null = null;
  let prevLabel: string | null = null;
  if (range === "mtd") {
    windowStart = `${thisMonth}-01`;
    prevStart = `${lastMonth}-01`;
    const elapsed = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${windowStart}T00:00:00Z`)) / DAY);
    prevEnd = addDays(prevStart, elapsed) < `${thisMonth}-01` ? addDays(prevStart, elapsed) : lastDayOf(lastMonth);
    prevLabel = "vs same days last month";
  } else if (range === "lastmonth") {
    windowStart = `${lastMonth}-01`;
    windowEnd = lastDayOf(lastMonth);
    prevStart = `${addMonths(lastMonth, -1)}-01`;
    prevEnd = lastDayOf(addMonths(lastMonth, -1));
    prevLabel = "vs the month before";
  } else if (range === "all") {
    windowStart = earliestDay;
  } else {
    const n = Number(range);
    windowStart = addDays(today, -(n - 1));
    prevStart = addDays(windowStart, -n);
    prevEnd = addDays(windowStart, -1);
    prevLabel = `vs prev ${n === 365 ? "12m" : `${n}d`}`;
  }
  const inWin = (d: string) => d >= windowStart && d <= windowEnd;
  const inPrev = (d: string) => prevStart !== null && prevEnd !== null && d >= prevStart && d <= prevEnd;

  const win = { spend: 0, cogs: 0, opex: 0, prevSpend: prevStart && prevStart >= earliestDay ? 0 : (null as number | null), byCategory: [] as { category: string; spend: number }[] };
  const catMap = new Map<string, number>();
  const vendorMap = new Map<string, VendorRow>();
  const firstSeen = new Map<string, string>();
  for (const t of counted) {
    if (!burns(t)) continue;
    const prevFirst = firstSeen.get(t.vendor);
    if (!prevFirst || t.day < prevFirst) firstSeen.set(t.vendor, t.day);
    if (inWin(t.day)) {
      win.spend += t.spend;
      if (t.kind === "cogs") win.cogs += t.spend;
      else win.opex += t.spend;
      catMap.set(t.category, (catMap.get(t.category) ?? 0) + t.spend);
      const v = vendorMap.get(t.vendor) ?? { vendor: t.vendor, category: t.category, spend: 0, prev: 0, count: 0, firstDay: t.day };
      v.spend += t.spend;
      v.count++;
      vendorMap.set(t.vendor, v);
    } else if (inPrev(t.day)) {
      if (win.prevSpend !== null) win.prevSpend += t.spend;
      const v = vendorMap.get(t.vendor);
      if (v) v.prev += t.spend;
      else vendorMap.set(t.vendor, { vendor: t.vendor, category: t.category, spend: 0, prev: t.spend, count: 0, firstDay: t.day });
    }
  }
  win.byCategory = Array.from(catMap.entries()).map(([category, spend]) => ({ category, spend })).filter((c) => c.spend !== 0).sort((a, b) => b.spend - a.spend);
  const vendors = Array.from(vendorMap.values())
    .map((v) => ({ ...v, firstDay: firstSeen.get(v.vendor) ?? v.firstDay }))
    .filter((v) => v.spend !== 0)
    .sort((a, b) => b.spend - a.spend);

  // ── what changed: last full month vs the one before (this month while there's no full one)
  const cmpMonth = lastFull?.month ?? thisMonth;
  const cmpPrev = addMonths(cmpMonth, -1);
  const byVendorMonth = new Map<string, { cur: number; prev: number; category: string; count: number }>();
  for (const t of counted) {
    if (!burns(t)) continue;
    const m = monthOf(t.day);
    if (m !== cmpMonth && m !== cmpPrev) continue;
    const v = byVendorMonth.get(t.vendor) ?? { cur: 0, prev: 0, category: t.category, count: 0 };
    if (m === cmpMonth) { v.cur += t.spend; v.count++; }
    else v.prev += t.spend;
    byVendorMonth.set(t.vendor, v);
  }
  const cmpRows: VendorRow[] = Array.from(byVendorMonth.entries()).map(([vendor, v]) => ({
    vendor,
    category: v.category,
    spend: v.cur,
    prev: v.prev,
    count: v.count,
    firstDay: firstSeen.get(vendor) ?? `${cmpMonth}-01`,
  }));
  const newVendors = cmpRows.filter((v) => v.spend > 0 && monthOf(v.firstDay) === cmpMonth && cmpMonth > monthOf(earliestDay)).sort((a, b) => b.spend - a.spend);
  const risers = cmpRows
    .filter((v) => v.prev > 0 && v.spend - v.prev >= 5000 && v.spend >= v.prev * 1.3)
    .sort((a, b) => b.spend - b.prev - (a.spend - a.prev));

  // ── to sort
  const unc = counted.filter((t) => t.category === UNCATEGORIZED && t.spend > 0);

  // ── sync health
  if (lastRun && lastRun.ok === false && lastRun.error) warnings.unshift(`Last Brex sync failed: ${lastRun.error}`);
  else if (lastRun && now - Date.parse(lastRun.startedAt) > 36 * 3_600_000) warnings.push(`No Brex sync since ${lastRun.startedAt.slice(0, 10)}: is the finance-sync cron running?`);

  const stripeNote = !input.stripeConfigured ? "Stripe isn't connected, so net burn = gross burn." : stripe === null ? "Stripe didn't answer, so net burn = gross burn." : null;

  return {
      generatedAt: now,
      range,
      windowStart,
      windowEnd,
      prevLabel,
      lastRun,
      hasData: txns.length > 0 || cash !== null,
      cash,
      cashDay,
      cardOwed,
      cashSeries: cashDays.slice(-120).map((d) => ({ x: d, cash: cashByDay.get(d)! })),
      months,
      runway,
      mrr: stripe?.mrr ?? null,
      stripeNote,
      costPerActive,
      grossMargin,
      window: win,
      vendors,
      changes: { month: cmpMonth, prevMonth: cmpPrev, newVendors, risers },
      uncategorized: { count: unc.length, spend: unc.reduce((n, t) => n + t.spend, 0) },
      txns: counted.filter((t) => inWin(t.day)),
      rules: rules.map((r) => ({ pattern: String(r.pattern), vendor: String(r.vendor), category: String(r.category) })),
      warnings: Array.from(new Set(warnings)),
  };
}
