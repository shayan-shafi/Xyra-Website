// The company KPIs: what each one is, its shape, and how it reads in a
// table or an email. Shared by the server loader (src/lib/kpiSnapshot.ts),
// the Snapshot page (/admin/snapshot) and the investor update email
// (src/lib/investorEmail.ts); the daily / weekly digests can use it too.
//
// A KPI value is null when its source isn't reachable (no app service key,
// no Stripe key …): it reads "—", never a made-up 0.
//
// Pure module with NO imports (node:test loads it straight). The number
// formats copy src/app/admin/_ui/format.ts (which can't be imported from here
// without breaking that rule): whole numbers with commas, whole dollars, "12%".

export type KpiKey =
  | "visitors"
  | "startPressed"
  | "accounts"
  | "conversion"
  | "activated"
  | "dailyReadOnly"
  | "weeklyReadOnly"
  | "monthlyReadOnly"
  | "weeklyActives"
  | "dailyActions"
  | "weeklyActions"
  | "monthlyActions"
  | "paying"
  | "mrr"
  | "newSubs"
  | "canceledSubs"
  | "codeSignups"
  | "startToAccount"
  | "startToAccountPhone"
  | "startToAccountLaptop"
  | "aiConnected"
  | "aiHasMemory"
  | "aiImported"
  | "aiAutomatic"
  | "outreachSent"
  | "coldReplyRate"
  | "warmReplyRate"
  | "coldSignupRate"
  | "warmSignupRate";

export type KpiFormat = "int" | "money" | "ratio";

export type KpiDef = {
  key: KpiKey;
  label: string;
  format: KpiFormat;
  /** Which way is good, for colouring the delta. */
  good: "up" | "down";
  /** The admin tab that shows the same number. */
  tab: string;
  href: string;
  /** One line: what it counts. */
  info: string;
};

export const KPI_DEFS: KpiDef[] = [
  { key: "visitors", label: "Site visitors", format: "int", good: "up", tab: "Analytics", href: "/admin/analytics", info: "Unique people on xyra.dev (first-party, team and hidden people left out). Same number as Analytics → Visitors for this range." },
  { key: "startPressed", label: "Pressed Start", format: "int", good: "up", tab: "Analytics", href: "/admin/analytics", info: "People who pressed a real Start button or sent themselves the laptop link (src/lib/startPress.ts). Analytics → Pressed Start." },
  { key: "accounts", label: "Accounts created", format: "int", good: "up", tab: "Analytics", href: "/admin/analytics", info: "Every account made on app.xyra.dev, any source; team, test and hidden accounts left out. Analytics → Accounts." },
  { key: "conversion", label: "Visit → account", format: "ratio", good: "up", tab: "Analytics", href: "/admin/analytics", info: "Accounts made through a xyra.dev button ÷ visitors. Analytics → Visit → account." },
  { key: "activated", label: "Activated", format: "int", good: "up", tab: "Analytics", href: "/admin/funnel", info: "Accounts made in this period that have connected an AI by now (the iPhone widget key is not an AI). Analytics → Activated." },
  { key: "dailyReadOnly", label: "Active DAU", format: "int", good: "up", tab: "Users", href: "/admin/users", info: "Read-only: people who opened xyra or whose AI read their brain, but put nothing in that day, on an average day of the period. Anyone who added something (by hand or through their AI) is in Action instead. Today is left out while it's still running." },
  { key: "weeklyReadOnly", label: "Active WAU", format: "int", good: "up", tab: "Users", href: "/admin/users", info: "Read-only: people who opened xyra or whose AI read their brain in the period's last 7 days, but put nothing in. Anyone who added something (by hand or through their AI) is in Action instead." },
  { key: "weeklyActives", label: "Weekly actives", format: "int", good: "up", tab: "Users", href: "/admin/users", info: "Everyone who showed up (Active + Action): used xyra in the app or through their AI in the period's last 7 days (the whole period when it's a week or shorter). Same rule as the Users → Actives chart." },
  { key: "monthlyReadOnly", label: "Active MAU", format: "int", good: "up", tab: "Users", href: "/admin/users", info: "Read-only: people who opened xyra or whose AI read their brain in the 30 days ending on the period's last day, but put nothing in. Anyone who added something (by hand or through their AI) is in Action instead." },
  { key: "dailyActions", label: "Action DAU", format: "int", good: "up", tab: "Users", href: "/admin/users", info: "People who put something in on an average day of the period: a board row, a chat message, a memory or note, or a write from their AI. Agentic writes count. Opening the app or an AI only reading doesn't. Today is left out while it's still running." },
  { key: "weeklyActions", label: "Action WAU", format: "int", good: "up", tab: "Users", href: "/admin/users", info: "People who put something in (board row, chat, memory, note, or an AI write) in the period's last 7 days. Agentic writes count. Opening the app or an AI only reading doesn't." },
  { key: "monthlyActions", label: "Action MAU", format: "int", good: "up", tab: "Users", href: "/admin/users", info: "People who put something in (board row, chat, memory, note, or an AI write) in the 30 days ending on the period's last day. Agentic writes count. Opening the app or an AI only reading doesn't." },
  { key: "paying", label: "Paying subscribers", format: "int", good: "up", tab: "Revenue", href: "/admin/revenue", info: "Active or past-due subscriptions paying more than $0, at the end of the period (now, if the period runs into today). Revenue → Paying." },
  { key: "mrr", label: "MRR", format: "money", good: "up", tab: "Revenue", href: "/admin/revenue", info: "Monthly recurring revenue after coupons, at the end of the period (now, if it runs into today). Revenue → MRR." },
  { key: "newSubs", label: "New subscriptions", format: "int", good: "up", tab: "Revenue", href: "/admin/revenue", info: "Subscriptions that started paying in the period (after any trial). Revenue → New." },
  { key: "canceledSubs", label: "Canceled subscriptions", format: "int", good: "down", tab: "Revenue", href: "/admin/revenue", info: "Paying subscriptions that ended in the period. Revenue → Churned." },
  { key: "startToAccount", label: "Sign-up conversion", format: "ratio", good: "up", tab: "Funnel", href: "/admin/funnel#start-no-account", info: "Of the new people who pressed Start, the share who made an account. People who were only signing back in are left out. Funnel → Pressed Start → made an account?" },
  { key: "startToAccountPhone", label: "Sign-up conversion, phone", format: "ratio", good: "up", tab: "Funnel", href: "/admin/funnel#start-no-account", info: "The same, for people whose first Start press was on a phone (they get a link to open on a laptop)." },
  { key: "startToAccountLaptop", label: "Sign-up conversion, laptop", format: "ratio", good: "up", tab: "Funnel", href: "/admin/funnel#start-no-account", info: "The same, for people whose first Start press was on a laptop or desktop." },
  { key: "aiConnected", label: "Connected an AI", format: "ratio", good: "up", tab: "Funnel", href: "/admin/funnel#auto-save", info: "Of new accounts (made since 2026-12-16), the share that connected an AI. Funnel → New accounts → set up their AI?" },
  { key: "aiHasMemory", label: "Has a memory", format: "ratio", good: "up", tab: "Funnel", href: "/admin/funnel#auto-save", info: "Of new accounts (since 2026-12-16) that connected an AI, counted against all new accounts: the share with at least one memory in their brain. Background tool syncs don't count." },
  { key: "aiImported", label: "Ran the import", format: "ratio", good: "up", tab: "Funnel", href: "/admin/funnel#auto-save", info: "Of new accounts (since 2026-12-16), the share whose AI actually sent over what it knows. Pressing the button alone doesn't count." },
  { key: "aiAutomatic", label: "Made it automatic", format: "ratio", good: "up", tab: "Funnel", href: "/admin/funnel#auto-save", info: "Of new accounts (since 2026-12-16), the share whose automatic saving is proven: they said \"it's saved\" in the app and their AI has saved to xyra since, outside an import. Can lag until they next use that AI." },
  { key: "outreachSent", label: "Outreach sent", format: "int", good: "up", tab: "Activity", href: "/admin/activity", info: "DMs and emails sent to people (cold and warm), from the activity log." },
  { key: "coldReplyRate", label: "Cold reply rate", format: "ratio", good: "up", tab: "Activity", href: "/admin/activity", info: "Replies ÷ messages sent, to people who didn't know us. From the activity log." },
  { key: "warmReplyRate", label: "Warm reply rate", format: "ratio", good: "up", tab: "Activity", href: "/admin/activity", info: "Replies ÷ messages sent, to people who knew us or asked. From the activity log." },
  { key: "coldSignupRate", label: "Cold → signup", format: "ratio", good: "up", tab: "Activity", href: "/admin/activity", info: "Signups matched to cold outreach ÷ cold messages sent. Signups are matched by the Claude-in-Chrome review." },
  { key: "warmSignupRate", label: "Warm → signup", format: "ratio", good: "up", tab: "Activity", href: "/admin/activity", info: "Signups matched to warm outreach ÷ warm messages sent. Signups are matched by the Claude-in-Chrome review." },
  { key: "codeSignups", label: "Code / referral signups", format: "int", good: "up", tab: "Analytics", href: "/admin/referrals", info: "Accounts that came in with a code: a friend's invite, a promo or a trial code (src/lib/codeSource.ts). Analytics → Accounts with an invite code." },
];

export const KPI_DEF: Record<KpiKey, KpiDef> = Object.fromEntries(KPI_DEFS.map((d) => [d.key, d])) as Record<KpiKey, KpiDef>;

/** value = this period, prev = the previous one. null = source not reachable. */
export type KpiValue = { value: number | null; prev: number | null };

export type KpiSources = {
  /** xyra.dev's own Supabase (analytics_events, ship_events). */
  site: boolean;
  /** The app's Supabase (accounts, activation, activity). */
  app: boolean;
  /** Stripe (subscriptions, MRR). */
  stripe: boolean;
};

export type KpiWindowInfo = { fromIso: string; toIso: string; fromDay: string; toDay: string; label: string };

export type KpiSnapshot = {
  generatedAt: number;
  window: KpiWindowInfo;
  prevWindow: KpiWindowInfo;
  kpis: Record<KpiKey, KpiValue>;
  sources: KpiSources;
  currency: string;
  /** Things worth knowing about these numbers (a source down, a partial read). */
  notes: string[];
};

/**
 * One Chicago week (Mon–Sun) of the trend: every KPI, read as the snapshot
 * reads it with that week as the period. null = source not reachable.
 */
export type WeeklyKpiPoint = {
  weekStart: string;
  label: string;
  /** This week, still running. */
  partial: boolean;
} & Record<KpiKey, number | null>;

/** Every KPI has a weekly trend (the Snapshot chart; the email chart picks one). */
export type TrendMetric = KpiKey;
export const TREND_METRICS: { key: TrendMetric; label: string; format: KpiFormat }[] = KPI_DEFS.map((d) => ({ key: d.key, label: d.label, format: d.format }));

/** Blank KPI set (everything unknown). */
export function emptyKpis(): Record<KpiKey, KpiValue> {
  return Object.fromEntries(KPI_DEFS.map((d) => [d.key, { value: null, prev: null }])) as Record<KpiKey, KpiValue>;
}

// ── formatting ──────────────────────────────────────────────────────────────

const DASH = "—";
const ok = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n);

export function fmtKpiInt(n: number | null | undefined): string {
  return ok(n) ? Math.round(n).toLocaleString("en-US") : DASH;
}

/** Cents → "$1,234" (whole dollars; cents shown under $10 when there are any). */
export function fmtKpiMoney(cents: number | null | undefined, currency = "usd"): string {
  if (!ok(cents)) return DASH;
  const v = cents / 100;
  const whole = Number.isInteger(v);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
    minimumFractionDigits: 0,
    maximumFractionDigits: v !== 0 && Math.abs(v) < 10 && !whole ? 2 : 0,
  }).format(v);
}

/** 0.123 → "12.3%" under 10%, "12%" above. */
export function fmtKpiPct(ratio: number | null | undefined): string {
  if (!ok(ratio)) return DASH;
  const p = ratio * 100;
  const d = Math.abs(p) < 10 && p !== 0 ? 1 : 0;
  return `${p.toFixed(d).replace(/\.0$/, "")}%`;
}

export function fmtKpi(key: KpiKey, v: number | null | undefined, currency = "usd"): string {
  const f = KPI_DEF[key].format;
  return f === "money" ? fmtKpiMoney(v, currency) : f === "ratio" ? fmtKpiPct(v) : fmtKpiInt(v);
}

export type KpiDelta = {
  /** cur − prev, in the KPI's own unit (ratio points for a ratio). null = no comparison. */
  abs: number | null;
  /** (cur − prev) / prev; null when prev is 0 or unknown, or for a ratio. */
  rel: number | null;
  tone: "good" | "bad" | "neutral";
  /** "+12 (+30%)", "−$40", "+1.5 pts", "no change", or null. */
  text: string | null;
};

export function kpiDelta(key: KpiKey, v: KpiValue, currency = "usd"): KpiDelta {
  const def = KPI_DEF[key];
  if (!ok(v.value) || !ok(v.prev)) return { abs: null, rel: null, tone: "neutral", text: null };
  const raw = v.value - v.prev;
  // A ratio moves in tenths of a point (shown that way); less than that is no change.
  const abs = def.format === "ratio" ? Math.round(raw * 1000) / 1000 : raw;
  const rel = def.format !== "ratio" && v.prev > 0 ? abs / v.prev : null;
  const tone: KpiDelta["tone"] = abs === 0 ? "neutral" : (abs > 0) === (def.good === "up") ? "good" : "bad";
  if (abs === 0) return { abs, rel, tone, text: "no change" };
  const sign = abs > 0 ? "+" : "−";
  const a = Math.abs(abs);
  let text: string;
  if (def.format === "ratio") text = `${sign}${(a * 100).toFixed(a * 100 < 10 ? 1 : 0).replace(/\.0$/, "")} pts`;
  else if (def.format === "money") text = `${sign}${fmtKpiMoney(a, currency)}`;
  else text = `${sign}${fmtKpiInt(a)}`;
  if (rel != null) text += ` (${sign}${Math.round(Math.abs(rel) * 100)}%)`;
  return { abs, rel, tone, text };
}

/** The KPIs that go into the investor email, in order. */
export const EMAIL_KPIS: KpiKey[] = ["mrr", "paying", "newSubs", "canceledSubs", "accounts", "activated", "weeklyActives", "visitors", "startPressed", "conversion", "codeSignups"];

export type KpiRow = { key: KpiKey; label: string; value: string; prev: string; delta: string | null; tone: KpiDelta["tone"] };

/** Formatted rows for a table or an email (unknown values read "—"). */
export function kpiRows(s: Pick<KpiSnapshot, "kpis" | "currency">, keys: KpiKey[] = EMAIL_KPIS): KpiRow[] {
  return keys.map((key) => {
    const v = s.kpis[key];
    const d = kpiDelta(key, v, s.currency);
    return { key, label: KPI_DEF[key].label, value: fmtKpi(key, v.value, s.currency), prev: fmtKpi(key, v.prev, s.currency), delta: d.text, tone: d.tone };
  });
}

/** The trend values of one metric (null where unknown). */
export function trendValues(points: WeeklyKpiPoint[], metric: TrendMetric): (number | null)[] {
  return points.map((p) => p[metric]);
}
