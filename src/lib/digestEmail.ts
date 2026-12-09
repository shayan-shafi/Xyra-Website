// The founders' two internal digests, built from the KPI snapshot
// (src/lib/kpiSnapshot.ts) so every number matches /admin/snapshot:
//
//   daily   yesterday (Chicago): visitors, pressed Start, accounts,
//           visit → account, activated, each vs the same weekday last week;
//           the last 7 days as small columns; yesterday's new accounts.
//   weekly  last Mon–Sun (Chicago): the week's KPIs vs the week before, 12
//           weeks of visitors and accounts, what we shipped, what we did.
//
// Data is read in src/lib/digests.ts; this module only lays it out, so the
// cron routes, the admin preview (/admin/snapshot/digest-preview) and the
// tests all render the same bytes. A KPI whose source isn't reachable is
// null and reads "—".
//
// Look: the admin's light theme (src/lib/emailKit.ts → tokens.css), tables +
// inline styles only, readable in Gmail on a phone. Plain text alongside.
//
// Pure module: imports only other pure modules, by their .ts path, so
// node:test loads it straight.

import { barChart, barChartText, bulletList, button, C, card, digestShell, esc, FONT, heading, kpiTable, miniColumns, mutedLine, tileGrid, type EmailChart, type EmailTile } from "./emailKit.ts";
import { EMAIL_KPIS, fmtKpi, fmtKpiInt, fmtKpiMoney, KPI_DEF, kpiDelta, kpiRows, type KpiKey, type KpiSnapshot, type WeeklyKpiPoint } from "./kpiDefs.ts";
import { moreLine, shippedTitles, type ShipLike } from "./shippedList.ts";
import { addDays, chicagoDay } from "./kpiWindows.ts";

export const SNAPSHOT_URL = "https://xyra.dev/admin/snapshot";

export type BuiltDigest = { subject: string; html: string; text: string };

export type DigestDay = { day: string; visitors: number | null; accounts: number | null };
export type DigestAccount = { name: string | null; email: string; ai: boolean };

export type DailyDigestInput = {
  /** Window = yesterday; prevWindow = the same weekday a week before. */
  snapshot: KpiSnapshot;
  /** The last 7 days, oldest first, yesterday last. */
  days: DigestDay[];
  /** Yesterday's new accounts; null = the app database isn't reachable. */
  newAccounts: DigestAccount[] | null;
  demo?: boolean;
};

export type WeeklyDigestInput = {
  /** Window = last Mon–Sun; prevWindow = the week before. */
  snapshot: KpiSnapshot;
  /** Complete weeks, oldest first (the running week left out). */
  weeks: WeeklyKpiPoint[];
  /** The week's product releases; null = the changelog isn't readable. */
  shipped: ShipLike[] | null;
  /** Growth activity lines (snapshot/activity.ts). */
  activity: { text: string; detail?: string | null }[];
  demo?: boolean;
};

export const DAILY_KPIS: KpiKey[] = ["visitors", "startPressed", "accounts", "conversion", "activated"];
export const WEEKLY_TILES: KpiKey[] = ["visitors", "accounts", "weeklyActives", "mrr"];
export const NEW_ACCOUNTS_MAX = 25;

/** The daily window: yesterday (Chicago), compared with the same weekday a week earlier. */
export function dailyWindows(now: number = Date.now()) {
  const today = chicagoDay(now);
  const day = addDays(today, -1);
  const prevDay = addDays(day, -7);
  return {
    day,
    cur: { fromDay: day, toDay: today },
    prev: { fromDay: prevDay, toDay: addDays(prevDay, 1) },
    /** The 7 days ending yesterday. */
    series: { fromDay: addDays(day, -6), toDay: today },
  };
}

// ── labels ──────────────────────────────────────────────────────────────────

const atNoon = (day: string) => new Date(`${day}T12:00:00Z`);
/** "Tue, Dec 8" */
export const dayLabel = (day: string) => atNoon(day).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
/** "Tue" */
const weekday = (day: string) => atNoon(day).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });

function tiles(s: KpiSnapshot, keys: KpiKey[], prevName: string): EmailTile[] {
  return keys.map((k) => {
    const v = s.kpis[k];
    const d = kpiDelta(k, v, s.currency);
    return {
      label: KPI_DEF[k].label,
      value: fmtKpi(k, v.value, s.currency),
      delta: d.text,
      tone: d.tone,
      foot: `${prevName}: ${fmtKpi(k, v.prev, s.currency)}`,
    };
  });
}

const hasNull = (s: KpiSnapshot, keys: KpiKey[]) => keys.some((k) => s.kpis[k].value == null);

function footnotes(s: KpiSnapshot, keys: KpiKey[], demo?: boolean): string[] {
  const out: string[] = [];
  if (demo) out.push("Sample data (?demo=1): nothing was read.");
  if (hasNull(s, keys)) out.push("— = that source isn't reachable from here.");
  for (const n of s.notes.slice(0, 3)) out.push(n);
  return out;
}

function footer(notes: string[]): string[] {
  const rows = [button(SNAPSHOT_URL, "Open the Snapshot →", 20)];
  rows.push(
    `<tr><td style="padding:14px 4px 0 4px;font-family:${FONT};font-size:12px;line-height:17px;color:${C.muted};">Same numbers as <a href="${SNAPSHOT_URL}" style="color:${C.accentText};text-decoration:none;">xyra.dev/admin/snapshot</a>. Chicago time; team, test and hidden people left out.</td></tr>`,
  );
  for (const n of notes) rows.push(`<tr><td style="padding:4px 4px 0 4px;font-family:${FONT};font-size:12px;line-height:17px;color:${C.muted};">${esc(n)}</td></tr>`);
  return rows;
}

/** button() sits in the page column; give it the same 4px side gutter as the cards. */
const padded = (rows: string[]) => rows.map((r) => r.replace(/^<tr><td style="padding:(\d+)px 0 0 0;">/, '<tr><td style="padding:$1px 4px 0 4px;">'));

// ── daily ───────────────────────────────────────────────────────────────────

export function buildDailyDigest(input: DailyDigestInput): BuiltDigest {
  const s = input.snapshot;
  const day = s.window.fromDay;
  const prevName = `last ${weekday(s.prevWindow.fromDay)}`;
  const v = (k: KpiKey) => fmtKpi(k, s.kpis[k].value, s.currency);

  const subject = `xyra daily · ${dayLabel(day)} · ${v("visitors")} visitors, ${v("accounts")} ${v("accounts") === "1" ? "account" : "accounts"}${input.demo ? " [sample]" : ""}`;
  const meta = `Yesterday, Chicago time · changes vs ${dayLabel(s.prevWindow.fromDay)} (same weekday last week)`;

  const rows: string[] = [];
  rows.push(tileGrid(tiles(s, DAILY_KPIS, prevName), 3));

  const days = input.days.slice(-7);
  const col = (k: "visitors" | "accounts") => days.map((d) => ({ label: weekday(d.day), value: d[k], display: fmtKpiInt(d[k]), highlight: d.day === day }));
  const charts: string[] = [];
  if (days.some((d) => d.visitors != null)) charts.push(miniColumns("Visitors", col("visitors")));
  if (days.some((d) => d.accounts != null)) {
    if (charts.length) charts.push(`<tr><td style="height:14px;line-height:14px;font-size:1px;">&nbsp;</td></tr>`);
    charts.push(miniColumns("Accounts", col("accounts")));
  }
  if (charts.length) rows.push(card([heading("Last 7 days", 14), ...charts]));

  if (input.newAccounts) {
    const list = input.newAccounts;
    const body: string[] = [heading(`New accounts yesterday (${list.length})`, 14)];
    if (list.length === 0) body.push(mutedLine("None."));
    else {
      body.push(bulletList(list.slice(0, NEW_ACCOUNTS_MAX).map((a) => ({ main: accountLine(a) }))));
      const more = moreLine(list.length - NEW_ACCOUNTS_MAX);
      if (more) body.push(mutedLine(more));
    }
    rows.push(card(body));
  }

  rows.push(...padded(footer(footnotes(s, DAILY_KPIS, input.demo))));

  const html = digestShell({
    title: subject,
    eyebrow: `xyra · daily${input.demo ? " · sample data" : ""}`,
    heading: dayLabel(day),
    meta,
    preheader: DAILY_KPIS.map((k) => `${KPI_DEF[k].label} ${v(k)}`).join(" · "),
    rows,
  });

  const t: string[] = [];
  t.push(`xyra daily · ${dayLabel(day)}${input.demo ? " (sample data)" : ""}`);
  t.push(meta);
  t.push("");
  t.push(...kpiText(s, DAILY_KPIS, prevName));
  if (days.length) {
    t.push("");
    t.push("LAST 7 DAYS (visitors / accounts)");
    for (const d of days) t.push(`${dayLabel(d.day).padEnd(12)} ${fmtKpiInt(d.visitors).padStart(6)} / ${fmtKpiInt(d.accounts)}`);
  }
  if (input.newAccounts) {
    t.push("");
    t.push(`NEW ACCOUNTS YESTERDAY (${input.newAccounts.length})`);
    if (input.newAccounts.length === 0) t.push("None.");
    for (const a of input.newAccounts.slice(0, NEW_ACCOUNTS_MAX)) t.push(`- ${accountLine(a)}`);
    const more = moreLine(input.newAccounts.length - NEW_ACCOUNTS_MAX);
    if (more) t.push(more);
  }
  t.push(...textFooter(footnotes(s, DAILY_KPIS, input.demo)));
  return { subject, html, text: t.join("\n") + "\n" };
}

function accountLine(a: DigestAccount): string {
  return `${a.name ? `${a.name} · ` : ""}${a.email}${a.ai ? " · connected an AI" : ""}`;
}

function kpiText(s: KpiSnapshot, keys: KpiKey[], prevName: string): string[] {
  const rows = kpiRows(s, keys);
  const w = Math.max(0, ...rows.map((r) => r.label.length));
  const vw = Math.max(0, ...rows.map((r) => r.value.length));
  return rows.map((r) => `${r.label.padEnd(w)}  ${r.value.padStart(vw)}  ${r.delta ?? "—"} (${prevName}: ${r.prev})`);
}

function textFooter(notes: string[]): string[] {
  return ["", `Snapshot: ${SNAPSHOT_URL}`, ...notes];
}

// ── weekly ──────────────────────────────────────────────────────────────────

function weekChart(weeks: WeeklyKpiPoint[], key: "visitors" | "accounts", title: string, color: string, currency: string): EmailChart | null {
  const bars = weeks.map((w) => ({ label: w.label, value: w[key], display: key === "accounts" || key === "visitors" ? fmtKpiInt(w[key]) : fmtKpiMoney(w[key], currency) }));
  if (bars.every((b) => b.value == null)) return null;
  return { title, bars, color };
}

export function buildWeeklyDigest(input: WeeklyDigestInput): BuiltDigest {
  const s = input.snapshot;
  const label = s.window.label;
  const prevLabel = s.prevWindow.label;
  const acc = s.kpis.accounts;
  const accDelta = kpiDelta("accounts", acc, s.currency);
  const subject = `xyra weekly · ${label} · ${fmtKpi("accounts", acc.value)} ${acc.value === 1 ? "account" : "accounts"}${accDelta.text && accDelta.text !== "no change" ? ` (${accDelta.text.replace(/ \(.*\)$/, "")})` : ""} · ${fmtKpi("mrr", s.kpis.mrr.value, s.currency)} MRR${input.demo ? " [sample]" : ""}`;
  const meta = `Mon–Sun, Chicago time · changes vs ${prevLabel}`;

  const rows: string[] = [];
  rows.push(tileGrid(tiles(s, WEEKLY_TILES, "week before"), 2));

  rows.push(card([heading("The week's numbers", 14), kpiTable(kpiRows(s, EMAIL_KPIS), { cur: "this week", change: "vs week before" })]));

  const n = input.weeks.length;
  const charts = [
    weekChart(input.weeks, "visitors", `Visitors per week, last ${n} weeks`, C.accent, s.currency),
    weekChart(input.weeks, "accounts", `Accounts per week, last ${n} weeks`, C.series2, s.currency),
  ].filter((c): c is EmailChart => !!c);
  if (charts.length) {
    const body = [heading("Week over week", 14)];
    charts.forEach((c, i) => {
      if (i) body.push(`<tr><td style="height:16px;line-height:16px;font-size:1px;">&nbsp;</td></tr>`);
      body.push(barChart(c));
    });
    rows.push(card(body));
  }

  const { titles, more } = shippedTitles(input.shipped);
  const shippedBody = [heading("What we shipped", 14)];
  if (input.shipped === null) shippedBody.push(mutedLine("The changelog isn't readable from here."));
  else if (titles.length === 0) shippedBody.push(mutedLine("No app, phone or backend releases this week."));
  else {
    shippedBody.push(bulletList(titles.map((main) => ({ main }))));
    const m = moreLine(more);
    if (m) shippedBody.push(mutedLine(m));
  }
  rows.push(card(shippedBody));

  const didBody = [heading("What we did", 14)];
  if (input.activity.length === 0) didBody.push(mutedLine("Nothing logged on /admin/activity this week."));
  else didBody.push(bulletList(input.activity.map((a) => ({ main: a.text, sub: a.detail ? [a.detail] : undefined }))));
  rows.push(card(didBody));

  rows.push(...padded(footer(footnotes(s, EMAIL_KPIS, input.demo))));

  const html = digestShell({
    title: subject,
    eyebrow: `xyra · weekly${input.demo ? " · sample data" : ""}`,
    heading: `Week of ${label}`,
    meta,
    preheader: WEEKLY_TILES.map((k) => `${KPI_DEF[k].label} ${fmtKpi(k, s.kpis[k].value, s.currency)}`).join(" · "),
    rows,
  });

  const t: string[] = [];
  t.push(`xyra weekly · week of ${label}${input.demo ? " (sample data)" : ""}`);
  t.push(meta);
  t.push("");
  t.push("THE WEEK'S NUMBERS");
  t.push(...kpiText(s, EMAIL_KPIS, "week before"));
  for (const c of charts) {
    t.push("");
    t.push(c.title.toUpperCase());
    t.push(...barChartText(c));
  }
  t.push("");
  t.push("WHAT WE SHIPPED");
  if (input.shipped === null) t.push("The changelog isn't readable from here.");
  else if (titles.length === 0) t.push("No app, phone or backend releases this week.");
  for (const x of titles) t.push(`- ${x}`);
  const m = moreLine(more);
  if (m) t.push(m);
  t.push("");
  t.push("WHAT WE DID");
  if (input.activity.length === 0) t.push("Nothing logged on /admin/activity this week.");
  for (const a of input.activity) t.push(`- ${a.text}${a.detail ? ` (${a.detail})` : ""}`);
  t.push(...textFooter(footnotes(s, EMAIL_KPIS, input.demo)));
  return { subject, html, text: t.join("\n") + "\n" };
}
