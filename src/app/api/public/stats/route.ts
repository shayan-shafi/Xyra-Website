import { NextResponse } from "next/server";
import { publicStats } from "@/lib/publicStats";

// GET /api/public/stats: xyra's headline numbers for shayanshafi.com.
// Aggregates only (see src/lib/publicStats.ts). CDN-cached for an hour.
export const dynamic = "force-dynamic";

const CACHE = "public, s-maxage=3600, stale-while-revalidate=86400";

export async function GET() {
  try {
    const stats = await publicStats();
    if (!stats) return NextResponse.json({ error: "unavailable" }, { status: 503 });
    return NextResponse.json(stats, { headers: { "Cache-Control": CACHE, "Access-Control-Allow-Origin": "*" } });
  } catch (e) {
    console.error("api/public/stats:", e);
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
}
