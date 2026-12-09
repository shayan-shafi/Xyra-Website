import { NextResponse } from "next/server";
import { activityTokenMatches, cleanActivityBatch, saveGrowthActivity } from "@/lib/growthActivity";

// Automated growth-activity logging (docs/activity-review.md): the daily
// Claude-in-Chrome review, or a phone shortcut. Never called by the admin UI.
//
//   POST /api/activity-log
//   Authorization: Bearer $ACTIVITY_LOG_TOKEN
//   { "mode": "set", "rows": [ { "day": "2026-12-08", "person": "shayan",
//       "channel": "instagram", "kind": "dms_sent", "count": 38,
//       "source": "review" } ] }
//
// Body: one row, an array of rows, or { rows, mode }. source is "review"
// (default) or "api". mode "set" (default) makes the count exactly that, so
// re-running a day's review never doubles it; mode "add" adds to the day's
// count (a shortcut's "I just sent 5 more"). A missing day = today (Chicago).
// 401 when ACTIVITY_LOG_TOKEN isn't set. Lives under /api (not /admin) because
// it uses that token, not the admin cookie.

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!activityTokenMatches(req.headers.get("authorization"), process.env.ACTIVITY_LOG_TOKEN)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const mode = body && typeof body === "object" && !Array.isArray(body) && (body as { mode?: unknown }).mode === "add" ? "add" : "set";
  const rows = cleanActivityBatch(body, { sources: ["review", "api"], defaultSource: "review" });
  if (!rows.ok) return NextResponse.json({ error: rows.error }, { status: 400 });
  const saved = await saveGrowthActivity(rows.value, mode);
  if (!saved.ok) return NextResponse.json({ error: saved.error, ...(saved.setupNeeded ? { setupNeeded: true } : {}) }, { status: saved.status });
  return NextResponse.json({
    ok: true,
    saved: saved.rows.length,
    rows: saved.rows.map(({ day, person, channel, kind, count, source }) => ({ day, person, channel, kind, count, source })),
  });
}
