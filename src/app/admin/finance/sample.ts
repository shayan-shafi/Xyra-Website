import { classify, spendOf } from "@/lib/financeRules";
import { dayKey } from "../_ui/format";
import { buildFinance, lastMonths, type BalanceRow, type FinanceData, type RangeKey, type TxRow } from "./reduce";

// Synthetic Brex history for /admin/finance?demo=1, so the populated layout can
// be checked without Brex or the finance tables. Never used by the real tab.
// Deterministic: same charges every load. Runs through the real categorizer
// and the real math (reduce.ts), card repayments and Stripe payouts included.

type Recurring = { raw: string; from: number; cents: (m: number) => number; day: number };

// m = months ago (0 = this month). Grows the way an early AI app's bill does.
const CARD: Recurring[] = [
  { raw: "SUPABASE.COM", from: 7, cents: (m) => (m > 3 ? 2500 : 59900), day: 3 },
  { raw: "VERCEL INC.", from: 7, cents: () => 2000, day: 4 },
  { raw: "OPENAI *API USAGE", from: 7, cents: (m) => 8000 + (7 - m) * 5200, day: 2 },
  { raw: "ANTHROPIC", from: 6, cents: (m) => 5000 + (6 - m) * 4100, day: 6 },
  { raw: "ELEVENLABS.IO", from: 5, cents: () => 2200, day: 9 },
  { raw: "RESEND", from: 7, cents: () => 2000, day: 11 },
  { raw: "EXPO", from: 5, cents: () => 9900, day: 14 },
  { raw: "TWITTER ONLINE ADS", from: 3, cents: (m) => 30000 + (3 - m) * 25000, day: 16 },
  { raw: "FIGMA", from: 7, cents: () => 1500, day: 7 },
  { raw: "CURSOR, AI POWERED IDE", from: 7, cents: () => 4000, day: 8 },
  { raw: "CLAUDE.AI SUBSCRIPTION", from: 7, cents: () => 20000, day: 1 },
  { raw: "GOOGLE*GSUITE_XYRA.DEV", from: 7, cents: () => 1400, day: 1 },
  { raw: "CARTA INC", from: 5, cents: (m) => (m === 5 ? 80000 : 0), day: 20 },
  { raw: "HIGGSFIELD AI", from: 1, cents: () => 7900, day: 18 },
  { raw: "SQ *BLUE BOTTLE COFFEE SAN FRANCISCO CA", from: 4, cents: (m) => 1850 + m * 120, day: 22 },
  { raw: "WEWORK MEMBERSHIP", from: 2, cents: () => 35000, day: 5 },
];

const REVENUE = [0, 0, 4000, 18000, 39000, 61000, 92000, 118000]; // by months ago, oldest first reversed below
const ACTIVE = [38, 52, 71, 96, 118, 151, 187, 214];

function shift(month: string, day: number): string {
  return `${month}-${String(Math.min(day, 28)).padStart(2, "0")}`;
}

function row(id: string, source: "card" | "cash", type: string, day: string, amount: number, raw: string): TxRow {
  const spend = spendOf(source, type, amount);
  const c = classify({ source, brexType: type, spend, merchantRaw: source === "card" ? raw : null, description: raw }, []);
  return {
    id,
    source,
    brex_type: type,
    posted_on: day,
    spend_cents: spend,
    currency: "USD",
    description: raw,
    merchant_raw: source === "card" ? raw : null,
    mcc: source === "card" ? "7372" : null,
    vendor: c.vendor,
    category: c.category,
    kind: c.kind,
    category_locked: false,
    expense_id: null,
  };
}

export function sampleFinance(range: RangeKey, now = Date.now()): FinanceData {
  const today = dayKey(now);
  const months = lastMonths(today, 8); // oldest … this month
  const rows: TxRow[] = [];
  const cardTotal = new Map<string, number>();
  months.forEach((month, i) => {
    const ago = months.length - 1 - i;
    for (const r of CARD) {
      if (ago > r.from) continue;
      const day = shift(month, r.day);
      if (day > today) continue;
      const cents = r.cents(ago);
      if (!cents) continue;
      rows.push(row(`ct_${month}_${r.raw.slice(0, 6)}`, "card", "PURCHASE", day, cents, r.raw));
      cardTotal.set(month, (cardTotal.get(month) ?? 0) + cents);
    }
    // a refund now and then
    if (ago === 2) rows.push(row(`ct_${month}_refund`, "card", "REFUND", shift(month, 24), 4000, "OPENAI *API USAGE"));
    // cash: pay last month's card off (a transfer: never burn), Stripe pays out, an ACH to the lawyer once
    const prev = months[i - 1];
    if (prev && shift(month, 2) <= today) rows.push(row(`cx_${month}_card`, "cash", "CARD_COLLECTION", shift(month, 2), -(cardTotal.get(prev) ?? 0), "Brex Card Payment"));
    const rev = REVENUE[i];
    if (rev && shift(month, 26) <= today) rows.push(row(`cx_${month}_stripe`, "cash", "PAYMENT", shift(month, 26), rev, "STRIPE TRANSFER"));
    if (ago === 4) rows.push(row(`cx_${month}_legal`, "cash", "PAYMENT", shift(month, 12), -250000, "ACH ORRICK HERRINGTON"));
    if (shift(month, 28) <= today) rows.push(row(`cx_${month}_int`, "cash", "INTEREST", shift(month, 28), 31000 - ago * 1200, "Interest"));
  });

  // Cash: one balance a week, walking down by net burn.
  const balances: BalanceRow[] = [];
  let cash = 21_000_000;
  for (let d = Date.parse(`${months[0]}-01T12:00:00Z`); d <= now; d += 7 * 86_400_000) {
    cash -= 160_000 + Math.round(Math.sin(d / 9e8) * 30_000);
    balances.push({ day: dayKey(d), kind: "cash", current_cents: cash, currency: "USD" });
  }
  balances.push({ day: today, kind: "card", current_cents: cardTotal.get(months[months.length - 1]) ?? 0, currency: "USD" });

  const revenue = new Map(months.map((m, i) => [m, REVENUE[i]]));
  const actives = new Map(months.map((m, i) => [m, ACTIVE[i]]));
  return buildFinance({
    now,
    today,
    range,
    rows,
    balances,
    rules: [{ pattern: "wework", vendor: "WeWork", category: "Admin & legal" }],
    stripe: { mrr: 124_500, monthly: revenue },
    stripeConfigured: true,
    actives,
    lastRun: { startedAt: new Date(now - 3 * 3_600_000).toISOString(), finishedAt: new Date(now - 3 * 3_600_000 + 4000).toISOString(), ok: true, error: null, trigger: "cron", fetched: rows.length, upserted: rows.length },
    warnings: [],
  });
}
