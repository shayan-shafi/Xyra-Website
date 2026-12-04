import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminApiAuth";
import { clearCached } from "@/lib/ttlCache";
import { syncBrex } from "@/lib/financeSync";

// "Sync now" on the Finance tab. Lives under /admin so the admin cookie is sent.
//   POST { full?: boolean }

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  if (!isAdminRequest()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { full?: unknown };
  const result = await syncBrex("manual", { full: body.full === true });
  clearCached("finance:");
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
