import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminApiAuth";
import {
  UUID_RE,
  cleanActivityBatch,
  cleanActivityPatch,
  deleteGrowthActivity,
  loadGrowthActivity,
  saveGrowthActivity,
  updateGrowthActivity,
  type WriteResult,
} from "@/lib/growthActivity";

// The growth activity log, for the admin (cookie auth; lives under /admin so
// the path-scoped admin cookie is sent).
//   GET    ?from=YYYY-MM-DD&to=YYYY-MM-DD    rows + totals (to exclusive)
//   POST   row | rows | { rows, mode }       mode "add" (default) adds to that
//                                            day's count; "set" replaces it
//   PATCH  { id, ...fields }                 change one row
//   DELETE { id }                            delete one row
// Rows written here are source "manual". Until the table exists every answer
// carries setupNeeded: true.

export const dynamic = "force-dynamic";

async function readBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

const unauthorized = () => NextResponse.json({ error: "Unauthorized" }, { status: 401 });

function answer(r: WriteResult) {
  return r.ok
    ? NextResponse.json({ ok: true, rows: r.rows })
    : NextResponse.json({ error: r.error, ...(r.setupNeeded ? { setupNeeded: true } : {}) }, { status: r.status });
}

export async function GET(request: Request) {
  if (!isAdminRequest()) return unauthorized();
  const p = new URL(request.url).searchParams;
  const data = await loadGrowthActivity({ fromIso: p.get("from"), toIso: p.get("to") });
  return NextResponse.json(data, { status: data.error ? 500 : 200 });
}

export async function POST(request: Request) {
  if (!isAdminRequest()) return unauthorized();
  const body = await readBody(request);
  if (body === undefined) return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  const mode = body && typeof body === "object" && !Array.isArray(body) && (body as { mode?: unknown }).mode === "set" ? "set" : "add";
  const rows = cleanActivityBatch(body, { sources: ["manual"], defaultSource: "manual" });
  if (!rows.ok) return NextResponse.json({ error: rows.error }, { status: 400 });
  return answer(await saveGrowthActivity(rows.value, mode));
}

export async function PATCH(request: Request) {
  if (!isAdminRequest()) return unauthorized();
  const body = (await readBody(request)) as Record<string, unknown> | undefined;
  const id = typeof body?.id === "string" ? body.id : "";
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "id is required." }, { status: 400 });
  const fields = { ...body };
  delete fields.id;
  const patch = cleanActivityPatch(fields);
  if (!patch.ok) return NextResponse.json({ error: patch.error }, { status: 400 });
  return answer(await updateGrowthActivity(id, patch.value));
}

export async function DELETE(request: Request) {
  if (!isAdminRequest()) return unauthorized();
  const body = (await readBody(request)) as Record<string, unknown> | undefined;
  const id = typeof body?.id === "string" ? body.id : "";
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "id is required." }, { status: 400 });
  return answer(await deleteGrowthActivity(id));
}
