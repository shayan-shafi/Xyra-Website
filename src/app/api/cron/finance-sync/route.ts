import { NextResponse } from "next/server";
import { syncBrex } from "@/lib/financeSync";
import { isBrexConfigured } from "@/lib/brexAdmin";

// Daily Brex → finance_* sync (vercel.json crons). Also keeps the Brex user
// token alive: Brex retires a token after 90 days without a call.
//   ?full=1  re-read all history instead of the last 7 days

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Same cron-secret pattern as /api/cron/daily-signups.
function authOk(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  if ((request.headers.get("authorization") ?? "") === `Bearer ${secret}`) return true;
  return new URL(request.url).searchParams.get("secret") === secret;
}

export async function GET(request: Request) {
  if (!authOk(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isBrexConfigured) return NextResponse.json({ skipped: true, reason: "BREX_API_TOKEN is not set." });
  const full = new URL(request.url).searchParams.get("full") === "1";
  const result = await syncBrex("cron", { full });
  if (!result.ok) console.error("finance-sync:", result.errors.join(" · "));
  return NextResponse.json(result, { status: result.ok ? 200 : 500 });
}
