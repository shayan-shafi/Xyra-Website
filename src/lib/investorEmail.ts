// The investor update email: "how our KPIs are moving + what we shipped +
// what we did", built from the Snapshot page (/admin/snapshot).
//
// One builder for every place the email shows up, so what you preview, copy
// and send are the same bytes:
//   - the page's live preview, Copy email (text/html) and Copy plain text
//   - /admin/snapshot/send and /admin/snapshot/test-send (server re-reads the
//     numbers and rebuilds the email; it never trusts HTML from the browser)
//
// Email-safe HTML: tables + inline styles only, no images, no scripts, no
// web fonts, no CSS classes. The week-by-week chart is a table of horizontal
// bars (a coloured cell whose width is the value), which survives Gmail,
// Apple Mail and Outlook, and pastes cleanly into a Gmail draft.
//
// Voice (like _ui/emailDraft.ts): Cole, lowercase, short, plain. Signed "cole".
//
// Pure module: imports only other pure modules, by their .ts path, so
// node:test loads it straight.

import { barChart, barChartText, bulletList, C, esc, heading, kpiTable, mutedLine, paragraphs, textBlock, type EmailBar, type EmailKpi } from "./emailKit.ts";

export { barWidths } from "./emailKit.ts";
export type { EmailBar, EmailKpi };
export type EmailShipped = { headline: string; items?: string[] };
/** One thing we did (growth activity log, src/lib/growthActivity.ts, plugged in later). */
export type EmailActivity = { text: string; detail?: string | null };

export type InvestorEmailInput = {
  subject: string;
  /** Paragraphs separated by a blank line. */
  intro: string;
  /** "Dec 1 – Dec 7" */
  periodLabel: string;
  /** "Nov 24 – Nov 30": what the deltas compare with. */
  prevLabel: string;
  kpis: EmailKpi[];
  chart: { title: string; bars: EmailBar[] } | null;
  /** Titles (src/lib/shippedList.ts: de-duplicated, capped). */
  shipped: EmailShipped[];
  /** Releases cut by the cap: a "+N more" line. */
  shippedMore?: number;
  /** Optional "what we did" section; empty or missing = left out. */
  activity?: EmailActivity[] | null;
  /** Lines after the sections, e.g. "talk soon,\ncole". */
  signoff: string;
};

export const DEFAULT_SIGNOFF = "talk soon,\ncole";

/** "xyra update: dec 1 – dec 7" */
export function defaultSubject(periodLabel: string): string {
  return `xyra update: ${periodLabel.toLowerCase()}`;
}

export function defaultIntro(periodLabel: string): string {
  return [
    "hey,",
    `quick update on xyra for ${periodLabel.toLowerCase()}. the numbers are below with how they moved, then what we shipped.`,
    "if anything stands out or you know someone we should talk to, just reply.",
  ].join("\n\n");
}

// ── HTML ────────────────────────────────────────────────────────────────────
// The blocks (KPI table, bar chart, lists) live in src/lib/emailKit.ts, shared
// with the founders' daily / weekly digests.

export function buildInvestorEmailHtml(input: InvestorEmailInput): string {
  const parts: string[] = [];
  parts.push(textBlock(input.intro));
  parts.push(heading(`the numbers · ${input.periodLabel.toLowerCase()}`));
  parts.push(kpiTable(input.kpis, { cur: "this period", change: `vs ${input.prevLabel.toLowerCase()}` }));
  if (input.chart && input.chart.bars.length) {
    parts.push(heading("week by week"));
    parts.push(barChart(input.chart));
  }
  if (input.shipped.length) {
    parts.push(heading("what we shipped"));
    parts.push(bulletList(input.shipped.map((s) => ({ main: s.headline, sub: s.items }))));
    if (input.shippedMore) parts.push(mutedLine(`+${input.shippedMore} more`));
  }
  if (input.activity && input.activity.length) {
    parts.push(heading("what we did"));
    parts.push(bulletList(input.activity.map((a) => ({ main: a.text, sub: a.detail ? [a.detail] : undefined }))));
  }
  if (input.signoff.trim()) parts.push(textBlock(input.signoff, 28));

  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(input.subject)}</title></head>
<body style="margin:0;padding:0;background:${C.surface};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.surface};"><tr><td align="center" style="padding:24px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
${parts.join("\n")}
</table>
</td></tr></table>
</body></html>`;
}

// ── plain text ──────────────────────────────────────────────────────────────

export function buildInvestorEmailText(input: InvestorEmailInput): string {
  const out: string[] = [];
  out.push(paragraphs(input.intro).join("\n\n"));
  out.push("");
  out.push(`THE NUMBERS · ${input.periodLabel.toUpperCase()} (vs ${input.prevLabel})`);
  const w = Math.max(0, ...input.kpis.map((k) => k.label.length));
  for (const k of input.kpis) out.push(`- ${k.label.padEnd(w)}  ${k.value}${k.delta ? `  (${k.delta})` : ""}`);
  if (input.chart && input.chart.bars.length) {
    out.push("");
    out.push(`WEEK BY WEEK: ${input.chart.title.toLowerCase()}`);
    out.push(...barChartText(input.chart));
  }
  if (input.shipped.length) {
    out.push("");
    out.push("WHAT WE SHIPPED");
    for (const s of input.shipped) {
      out.push(`- ${s.headline}`);
      for (const it of s.items ?? []) out.push(`    - ${it}`);
    }
    if (input.shippedMore) out.push(`+${input.shippedMore} more`);
  }
  if (input.activity && input.activity.length) {
    out.push("");
    out.push("WHAT WE DID");
    for (const a of input.activity) out.push(`- ${a.text}${a.detail ? ` (${a.detail})` : ""}`);
  }
  if (input.signoff.trim()) {
    out.push("");
    out.push(input.signoff.trim());
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n") + "\n";
}

// ── recipients ──────────────────────────────────────────────────────────────

export type RecipientList = {
  /** Lowercased, deduped, in the order pasted. */
  valid: string[];
  /** Anything with an @ that isn't a valid address, as typed. */
  invalid: string[];
  /** Repeats dropped. */
  duplicates: number;
};

/**
 * Emails pasted any way at all: one per line, commas, semicolons, spaces,
 * tabs, "Name <email>", a column copied from a sheet, mailto: links. Words
 * without an @ (names) are ignored; anything with an @ that `isValid` refuses
 * is listed as invalid. Pass src/lib/emailValidation.ts isValidEmail.
 */
export function parseRecipientList(text: string, isValid: (email: string) => boolean): RecipientList {
  const seen = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];
  let duplicates = 0;
  const tokens = (text ?? "").replace(/<([^<>]*)>/g, " $1 ").split(/[\s,;]+/);
  for (const raw of tokens) {
    const t = raw
      .trim()
      .replace(/^mailto:/i, "")
      .replace(/^["'(\[{]+|["')\]}.:]+$/g, "");
    if (!t || !t.includes("@")) continue;
    const email = t.toLowerCase();
    if (!isValid(email)) {
      invalid.push(raw.trim());
      continue;
    }
    if (seen.has(email)) {
      duplicates++;
      continue;
    }
    seen.add(email);
    valid.push(email);
  }
  return { valid, invalid, duplicates };
}

export const INVESTOR_TEMPLATE_ID = "investor-update";
export const INVESTOR_FROM = "cole@xyra.dev";
export const INVESTOR_FROM_NAME = "Cole from xyra";
export const INVESTOR_MAX_RECIPIENTS = 200;

/** Send-log key for one period: re-sending the same period skips people who already got it. */
export function investorCampaignKey(fromDay: string, toDay: string): string {
  return `investor-update-${fromDay}-${toDay}`;
}

export type SendPlan = {
  willSend: string[];
  skippedInvalid: string[];
  /** Already sent this period's update (send log). */
  skippedDuplicate: string[];
  error: string | null;
};

/**
 * Who a real send emails, from the raw request body's recipient list. Strings
 * only, lowercased, deduped, validated, capped; people already logged for this
 * campaign are skipped. Used by /admin/snapshot/send before anything is sent.
 */
export function planInvestorSend(raw: unknown, isValid: (email: string) => boolean, alreadySent: ReadonlySet<string> = new Set(), max = INVESTOR_MAX_RECIPIENTS): SendPlan {
  const list = Array.isArray(raw) ? raw : [];
  const all = Array.from(new Set(list.filter((e): e is string => typeof e === "string").map((e) => e.trim().toLowerCase()).filter(Boolean)));
  const skippedInvalid = all.filter((e) => !isValid(e));
  const valid = all.filter((e) => isValid(e));
  const skippedDuplicate = valid.filter((e) => alreadySent.has(e));
  const willSend = valid.filter((e) => !alreadySent.has(e));
  let error: string | null = null;
  if (all.length === 0) error = "Add at least one recipient.";
  else if (valid.length === 0) error = "None of the recipients is a valid email address.";
  else if (valid.length > max) error = `Too many recipients (${valid.length}). The most is ${max}.`;
  else if (willSend.length === 0) error = "Everyone on the list already got this period's update.";
  return { willSend: error ? [] : willSend, skippedInvalid, skippedDuplicate, error };
}
