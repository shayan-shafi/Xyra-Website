import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminApiAuth";
import { fetchPersonActivity, samplePersonActivity } from "../activityFetch";

// One person's day-by-day use for the Roster drawer chart.
//   GET ?id=<auth user id>    last 90 days (or since signup), by how, + every email sent
//   GET ?id=demo-<n>          the ?demo=1 sample person (no database read)
// Admin cookie required. Read-only.

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  if (!isAdminRequest()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = new URL(request.url).searchParams.get("id")?.trim() ?? "";
  if (/^demo-\d{1,3}$/.test(id)) {
    const series = samplePersonActivity(id);
    return series ? NextResponse.json({ series }) : NextResponse.json({ error: "No such sample person." }, { status: 404 });
  }
  if (!UUID.test(id)) return NextResponse.json({ error: "A valid account id is required." }, { status: 400 });
  try {
    const series = await fetchPersonActivity(id);
    if (!series) return NextResponse.json({ error: "Couldn't read this account (app database not connected, or no such account)." }, { status: 404 });
    return NextResponse.json({ series });
  } catch (e) {
    console.error("admin/users/activity:", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
