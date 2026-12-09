import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminApiAuth";
import { esc } from "@/lib/emailKit";
import { dailyDigest, weeklyDigest, type DigestKind } from "@/lib/digests";

// /admin/snapshot/digest-preview?kind=daily|weekly[&demo=1][&format=text]
//
// The founders' daily / weekly digest exactly as the cron would send it now,
// rendered in the browser. NOTHING is sent and nothing is written: this only
// reads (the same builders as /api/cron/daily-signups and
// /api/cron/analytics-report). Admin only; lives under /admin so the
// path-scoped admin cookie reaches it. A thin preview bar (not part of the
// email) sits on top with the subject and links between the variants.
// demo=1: sample numbers, nothing read (like /admin/snapshot?demo=1).

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!isAdminRequest()) return NextResponse.redirect(new URL("/admin/snapshot", request.url));

  const url = new URL(request.url);
  const kind: DigestKind = url.searchParams.get("kind") === "weekly" ? "weekly" : "daily";
  const demo = url.searchParams.get("demo") === "1";
  const asText = url.searchParams.get("format") === "text";

  let built: { subject: string; html: string; text: string };
  try {
    built = kind === "weekly" ? await weeklyDigest({ demo }) : await dailyDigest({ demo });
  } catch (e) {
    console.error("digest-preview:", e);
    return new NextResponse(`Couldn't build the ${kind} digest: ${e instanceof Error ? e.message : String(e)}`, {
      status: 500,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }

  const link = (k: DigestKind, opts: { demo?: boolean; text?: boolean } = {}) => {
    const q = new URLSearchParams({ kind: k });
    if (opts.demo) q.set("demo", "1");
    if (opts.text) q.set("format", "text");
    return `/admin/snapshot/digest-preview?${q}`;
  };
  const a = (href: string, label: string, on: boolean) =>
    `<a href="${esc(href)}" style="color:${on ? "#161616" : "#1f63b8"};font-weight:${on ? 600 : 400};text-decoration:none;margin-right:12px;">${esc(label)}</a>`;
  const bar = `<div style="position:sticky;top:0;z-index:10;background:#fcf2da;border-bottom:1px solid #e6e4de;padding:8px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:18px;color:#4f4e4a;">
<div><b style="color:#8a5a00;">Preview, not sent.</b> Subject: <span style="color:#161616;">${esc(built.subject)}</span></div>
<div style="margin-top:2px;">${a(link("daily", { demo, text: asText }), "Daily", kind === "daily")}${a(link("weekly", { demo, text: asText }), "Weekly", kind === "weekly")}${a(link(kind, { demo }), "HTML", !asText)}${a(link(kind, { demo, text: true }), "Plain text", asText)}${a(link(kind, { demo: !demo, text: asText }), demo ? "Real numbers" : "Sample data", false)}${a("/admin/snapshot", "← Snapshot", false)}</div>
</div>`;

  const body = asText
    ? `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(built.subject)}</title></head><body style="margin:0;background:#f7f6f3;">${bar}<pre style="margin:0;padding:16px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px;line-height:19px;color:#161616;white-space:pre-wrap;">${esc(built.text)}</pre></body></html>`
    : built.html.replace(/<body([^>]*)>/, (_m, attrs: string) => `<body${attrs}>${bar}`) // a function: "$140" in the subject must not read as $1;

  return new NextResponse(body, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" },
  });
}
