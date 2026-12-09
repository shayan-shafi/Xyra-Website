// Every xyra link in an email we send carries where it came from:
//   utm_source=email · utm_medium=email · utm_campaign=<campaign key>
// Email apps strip the referrer, so an untagged click lands as "direct" on
// Analytics (2026-12-09: newsletter clicks were hiding in direct). Applied to
// the final HTML and plain text of Email Ops / newsletter sends, test sends
// and the investor update, right before sending.
//   · only xyra.dev and app.xyra.dev links (any subdomain of xyra.dev)
//   · a link that already has a utm_source keeps its own tags
//   · /api/ links (unsubscribe, stop reminders, tracking) are left alone
// Pure module, NO imports (node:test loads it straight).

export type EmailTag = { campaign: string; medium?: string; content?: string | null };

const URL_RE = /https?:\/\/(?:[a-z0-9-]+\.)*xyra\.dev(?:[/?#][^\s"'<>)]*)?/gi;

function slug(v: string): string {
  return v.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "email";
}

/** One URL with the email tags added (or unchanged when it shouldn't be tagged). */
export function tagUrl(raw: string, tag: EmailTag, amp = "&"): string {
  // Trailing sentence punctuation is not part of the link.
  const m = /^(.*?)([.,;:!?]*)$/.exec(raw)!;
  const url = m[1];
  const tail = m[2];
  let u: URL;
  try {
    u = new URL(url.replace(/&amp;/g, "&"));
  } catch {
    return raw;
  }
  if (u.pathname.startsWith("/api/")) return raw;
  if (u.searchParams.has("utm_source")) return raw;
  const add: [string, string][] = [
    ["utm_source", "email"],
    ["utm_medium", tag.medium ?? "email"],
    ["utm_campaign", slug(tag.campaign)],
  ];
  if (tag.content) add.push(["utm_content", slug(tag.content)]);
  const extra = add.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join(amp);
  const hashAt = url.indexOf("#");
  const base = hashAt >= 0 ? url.slice(0, hashAt) : url;
  const hash = hashAt >= 0 ? url.slice(hashAt) : "";
  const sep = base.includes("?") ? (base.endsWith("?") || base.endsWith("&") || base.endsWith("&amp;") ? "" : amp) : "?";
  return `${base}${sep}${extra}${hash}${tail}`;
}

/**
 * Tag every xyra link in an HTML email: only inside href="…" (the link text a
 * reader sees stays clean); query separators written as &amp;.
 */
export function tagEmailHtml(html: string, tag: EmailTag): string {
  return html.replace(/(href\s*=\s*)(["'])(.*?)\2/gi, (_m, pre: string, q: string, url: string) =>
    `${pre}${q}${url.replace(URL_RE, (u) => tagUrl(u, tag, "&amp;"))}${q}`,
  );
}

/** Tag every xyra link in a plain-text email. */
export function tagEmailText(text: string, tag: EmailTag): string {
  return text.replace(URL_RE, (u) => tagUrl(u, tag, "&"));
}
