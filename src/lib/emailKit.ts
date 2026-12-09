// Email-safe building blocks shared by every internal / investor email built
// from the KPI snapshot: the investor update (src/lib/investorEmail.ts) and
// the founders' daily + weekly digests (src/lib/digestEmail.ts).
//
// Email-safe means: tables + inline styles only, no images, no scripts, no web
// fonts, no CSS classes. Survives Gmail (web + phone), Apple Mail and Outlook,
// and pastes cleanly into a Gmail draft.
//
// Colours are the admin's light theme (src/app/admin/_ui/tokens.css), so the
// emails read like the admin pages they come from.
//
// Pure module with NO imports (node:test loads it straight).

export const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/** tokens.css, light theme. */
export const C = {
  canvas: "#f7f6f3",
  surface: "#ffffff",
  sunken: "#f1f0ec",
  line: "#e6e4de",
  lineStrong: "#d3d1c9",
  fg: "#161616",
  fg2: "#4f4e4a",
  muted: "#6f6d66",
  accent: "#2a78d6", // series 1, marks
  accentText: "#1f63b8", // links
  accentSoft: "#a9c9ef", // a partial (still running) bar
  series2: "#eb6834",
  good: "#0f7a2e",
  bad: "#c0352f",
} as const;

export type Tone = "good" | "bad" | "neutral";
export const TONE: Record<Tone, string> = { good: C.good, bad: C.bad, neutral: C.muted };

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export const paragraphs = (text: string) =>
  text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

/** Section heading: small, muted, uppercase (like the admin's section titles). */
export function heading(text: string, top = 28): string {
  return `<tr><td style="padding:${top}px 0 8px 0;font-family:${FONT};font-size:12px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;color:${C.muted};">${esc(text)}</td></tr>`;
}

export type EmailKpi = { label: string; value: string; delta: string | null; tone: Tone; prev?: string };

/** KPI table: label · this period · change (and, when `showPrev`, the previous value). */
export function kpiTable(rows: EmailKpi[], cols: { cur: string; change: string; prev?: string }): string {
  const th = (t: string, align: "left" | "right", pad: string) =>
    `<td${align === "right" ? ' align="right"' : ""} style="padding:${pad};font-family:${FONT};font-size:12px;color:${C.muted};border-bottom:1px solid ${C.line};white-space:nowrap;">${t}</td>`;
  const head = `<tr>${th("&nbsp;", "left", "6px 8px 6px 0")}${th(esc(cols.cur), "right", "6px 8px")}${cols.prev ? th(esc(cols.prev), "right", "6px 8px") : ""}${th(esc(cols.change), "right", "6px 0 6px 8px")}</tr>`;
  const body = rows
    .map(
      (r) => `<tr>
<td style="padding:8px 8px 8px 0;font-family:${FONT};font-size:14px;color:${C.fg};border-bottom:1px solid ${C.line};">${esc(r.label)}</td>
<td align="right" style="padding:8px;font-family:${FONT};font-size:14px;font-weight:600;color:${C.fg};border-bottom:1px solid ${C.line};white-space:nowrap;">${esc(r.value)}</td>
${cols.prev ? `<td align="right" style="padding:8px;font-family:${FONT};font-size:13px;color:${C.muted};border-bottom:1px solid ${C.line};white-space:nowrap;">${esc(r.prev ?? "—")}</td>` : ""}
<td align="right" style="padding:8px 0 8px 8px;font-family:${FONT};font-size:13px;color:${TONE[r.tone]};border-bottom:1px solid ${C.line};white-space:nowrap;">${esc(r.delta ?? "—")}</td>
</tr>`,
    )
    .join("\n");
  return `<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">${head}\n${body}</table></td></tr>`;
}

/** Bar width in % of the widest bar (at least 1% for any non-zero value). */
export function barWidths(values: (number | null)[]): number[] {
  const max = Math.max(0, ...values.map((v) => (typeof v === "number" && Number.isFinite(v) ? v : 0)));
  return values.map((v) => {
    if (!(typeof v === "number" && Number.isFinite(v)) || v <= 0 || max <= 0) return 0;
    return Math.max(1, Math.round((v / max) * 100));
  });
}

export type EmailBar = { label: string; value: number | null; display: string; partial?: boolean };
export type EmailChart = { title: string; bars: EmailBar[]; color?: string };

/** Horizontal bars, one row per point (a coloured cell whose width is the value). */
export function barChart(chart: EmailChart): string {
  const widths = barWidths(chart.bars.map((b) => b.value));
  const color = chart.color ?? C.accent;
  const rows = chart.bars
    .map((b, i) => {
      const w = widths[i];
      const bar =
        w > 0
          ? `<table role="presentation" width="${w}%" cellpadding="0" cellspacing="0" border="0"><tr><td height="14" style="height:14px;line-height:14px;font-size:1px;background:${b.partial ? C.accentSoft : color};border-radius:2px;">&nbsp;</td></tr></table>`
          : `&nbsp;`;
      return `<tr>
<td width="56" style="width:56px;padding:3px 8px 3px 0;font-family:${FONT};font-size:12px;color:${C.muted};white-space:nowrap;">${esc(b.label)}</td>
<td style="padding:3px 0;">${bar}</td>
<td width="64" align="right" style="width:64px;padding:3px 0 3px 8px;font-family:${FONT};font-size:12px;color:${C.fg};white-space:nowrap;">${esc(b.display)}${b.partial ? `<span style="color:${C.muted};"> so far</span>` : ""}</td>
</tr>`;
    })
    .join("\n");
  return `<tr><td style="padding:0 0 4px 0;font-family:${FONT};font-size:13px;color:${C.fg};">${esc(chart.title)}</td></tr>
<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">${rows}</table></td></tr>`;
}

/** The same chart as text: "Nov 3  ████████ 1,204". */
export function barChartText(chart: EmailChart): string[] {
  const widths = barWidths(chart.bars.map((b) => b.value));
  const lw = Math.max(0, ...chart.bars.map((b) => b.label.length));
  return chart.bars.map((b, i) => {
    const n = Math.round(widths[i] / 5); // 20 chars at the widest
    return `${b.label.padEnd(lw)}  ${"█".repeat(n)}${n ? " " : ""}${b.display}${b.partial ? " so far" : ""}`;
  });
}

export function bulletList(items: { main: string; sub?: string[] }[]): string {
  const li = items
    .map(
      (it) =>
        `<li style="margin:0 0 8px 0;font-family:${FONT};font-size:14px;line-height:20px;color:${C.fg};">${esc(it.main)}${
          it.sub && it.sub.length
            ? `<ul style="margin:4px 0 0 0;padding-left:18px;">${it.sub.map((s) => `<li style="margin:0 0 2px 0;font-size:13px;line-height:18px;color:${C.muted};">${esc(s)}</li>`).join("")}</ul>`
            : ""
        }</li>`,
    )
    .join("\n");
  return `<tr><td><ul style="margin:0;padding-left:18px;">${li}</ul></td></tr>`;
}

/** A muted line under a list ("+3 more"). */
export function mutedLine(text: string, top = 0): string {
  return `<tr><td style="padding:${top}px 0 0 0;font-family:${FONT};font-size:13px;line-height:18px;color:${C.muted};">${esc(text)}</td></tr>`;
}

export function textBlock(text: string, top = 0): string {
  return paragraphs(text)
    .map(
      (p, i) =>
        `<tr><td style="padding:${i === 0 ? top : 12}px 0 0 0;font-family:${FONT};font-size:15px;line-height:22px;color:${C.fg};">${esc(p).replace(/\n/g, "<br>")}</td></tr>`,
    )
    .join("\n");
}

// ── digest pieces: tiles, mini columns, button, page shell ──────────────────

export type EmailTile = { label: string; value: string; delta: string | null; tone: Tone; foot?: string | null };

function tileCell(t: EmailTile, width: number): string {
  return `<td width="${width}%" valign="top" style="width:${width}%;padding:4px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;background:${C.surface};border:1px solid ${C.line};border-radius:10px;"><tr><td style="padding:12px 12px 11px 12px;">
<div style="font-family:${FONT};font-size:12px;line-height:16px;font-weight:500;color:${C.fg2};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(t.label)}</div>
<div style="padding-top:4px;font-family:${FONT};font-size:26px;line-height:32px;font-weight:600;letter-spacing:-0.02em;color:${t.value === "—" ? C.muted : C.fg};white-space:nowrap;">${esc(t.value)}</div>
<div style="padding-top:2px;font-family:${FONT};font-size:12px;line-height:16px;font-weight:500;color:${TONE[t.tone]};white-space:nowrap;">${esc(t.delta ?? "—")}</div>
${t.foot ? `<div style="padding-top:1px;font-family:${FONT};font-size:11px;line-height:15px;color:${C.muted};white-space:nowrap;">${esc(t.foot)}</div>` : ""}
</td></tr></table>
</td>`;
}

/**
 * KPI tiles like the admin's KpiTile, `perRow` to a row (3 fits a 360px phone
 * for short numbers). A short last row splits its width between its tiles.
 */
export function tileGrid(tiles: EmailTile[], perRow = 3): string {
  const rows: EmailTile[][] = [];
  for (let i = 0; i < tiles.length; i += perRow) rows.push(tiles.slice(i, i + perRow));
  return rows
    .map((r) => {
      const w = Math.floor(100 / r.length);
      return `<tr><td style="padding:0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;table-layout:fixed;"><tr>${r.map((t) => tileCell(t, w)).join("")}</tr></table></td></tr>`;
    })
    .join("\n");
}

export type EmailColumn = { label: string; value: number | null; display: string; highlight?: boolean };

/** Small vertical columns (a few days): value on top, bar, label under. */
export function miniColumns(title: string, cols: EmailColumn[], height = 44): string {
  const max = Math.max(0, ...cols.map((c) => (typeof c.value === "number" && Number.isFinite(c.value) ? c.value : 0)));
  const w = Math.floor(100 / Math.max(1, cols.length));
  const cell = (c: EmailColumn) => {
    const v = typeof c.value === "number" && Number.isFinite(c.value) ? c.value : 0;
    const h = max > 0 && v > 0 ? Math.max(2, Math.round((v / max) * height)) : 0;
    const bar = h
      ? `<table role="presentation" width="70%" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td height="${h}" style="height:${h}px;line-height:${h}px;font-size:1px;background:${c.highlight ? C.accent : C.accentSoft};border-radius:2px 2px 0 0;">&nbsp;</td></tr></table>`
      : `<table role="presentation" width="70%" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td height="1" style="height:1px;line-height:1px;font-size:1px;background:${C.lineStrong};">&nbsp;</td></tr></table>`;
    return `<td width="${w}%" valign="bottom" align="center" style="width:${w}%;padding:0 1px;">
<div style="font-family:${FONT};font-size:11px;line-height:14px;color:${c.highlight ? C.fg : C.muted};font-weight:${c.highlight ? 600 : 400};padding-bottom:2px;white-space:nowrap;">${esc(c.display)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="${height}" valign="bottom" style="height:${height}px;">${bar}</td></tr></table>
</td>`;
  };
  const labels = cols
    .map((c) => `<td align="center" style="padding:4px 1px 0 1px;font-family:${FONT};font-size:11px;line-height:14px;color:${c.highlight ? C.fg : C.muted};white-space:nowrap;">${esc(c.label)}</td>`)
    .join("");
  return `<tr><td style="padding:0 0 4px 0;font-family:${FONT};font-size:13px;color:${C.fg};">${esc(title)}</td></tr>
<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;table-layout:fixed;border-bottom:1px solid ${C.line};"><tr>${cols.map(cell).join("")}</tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;table-layout:fixed;"><tr>${labels}</tr></table></td></tr>`;
}

/** A dark button-like link (bulletproof enough for Gmail: a padded, filled table cell). */
export function button(href: string, label: string, top = 24): string {
  return `<tr><td style="padding:${top}px 0 0 0;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:${C.fg};border-radius:8px;"><a href="${esc(href)}" style="display:inline-block;padding:10px 16px;font-family:${FONT};font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;">${esc(label)}</a></td></tr></table></td></tr>`;
}

/**
 * The page around a digest: admin canvas background, a header (eyebrow,
 * title, meta), then the rows. Max 600px wide, 16px gutters on a phone.
 */
export function digestShell(opts: { title: string; eyebrow: string; heading: string; meta: string; preheader?: string; rows: string[] }): string {
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(opts.title)}</title></head>
<body style="margin:0;padding:0;background:${C.canvas};">
${opts.preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.canvas};font-size:1px;line-height:1px;">${esc(opts.preheader)}</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.canvas};"><tr><td align="center" style="padding:20px 12px 32px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
<tr><td style="padding:0 4px;font-family:${FONT};font-size:12px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;color:${C.muted};">${esc(opts.eyebrow)}</td></tr>
<tr><td style="padding:4px 4px 0 4px;font-family:${FONT};font-size:22px;line-height:28px;font-weight:600;letter-spacing:-0.01em;color:${C.fg};">${esc(opts.heading)}</td></tr>
<tr><td style="padding:2px 4px 12px 4px;font-family:${FONT};font-size:13px;line-height:18px;color:${C.muted};">${esc(opts.meta)}</td></tr>
${opts.rows.join("\n")}
</table>
</td></tr></table>
</body></html>`;
}

/** A white card holding section rows (heading/table/chart rows from above). */
export function card(rows: string[], top = 12): string {
  return `<tr><td style="padding:${top}px 4px 0 4px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;background:${C.surface};border:1px solid ${C.line};border-radius:10px;"><tr><td style="padding:4px 16px 18px 16px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${rows.join("\n")}
</table></td></tr></table></td></tr>`;
}
