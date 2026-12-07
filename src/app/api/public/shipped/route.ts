import { NextResponse } from "next/server";
import { publicShipped } from "@/lib/publicStats";

// GET /api/public/shipped: the last releases of the app, for shayanshafi.com.
// Headline + "new" items from the changelog summary only (see
// src/lib/publicStats.ts). CDN-cached for an hour.
export const dynamic = "force-dynamic";

const CACHE = "public, s-maxage=3600, stale-while-revalidate=86400";

export async function GET() {
  try {
    const shipped = await publicShipped(8);
    if (!shipped) return NextResponse.json({ error: "unavailable" }, { status: 503 });
    return NextResponse.json(shipped, { headers: { "Cache-Control": CACHE, "Access-Control-Allow-Origin": "*" } });
  } catch (e) {
    console.error("api/public/shipped:", e);
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
}
