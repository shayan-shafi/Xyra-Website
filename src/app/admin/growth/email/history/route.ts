import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminApiAuth";
import { loadHiddenPeople } from "@/lib/hiddenPeople";
import { isExcluded } from "@/lib/teamAccounts";
import { runIndex } from "../audiences";
import { loadPersonSends, loadRunRecipients, loadRuns } from "../history";

// READ-ONLY send history for Email Ops.
//   GET ?run=<id>     who one send reached (sent / pending), from the log
//   GET ?email=<text> every email logged for that address (exact with an @,
//                     else addresses containing the text), newest first
// Admin cookie required. Lives under /admin so the cookie is sent.

export const dynamic = "force-dynamic";

const MAX_PERSON_ROWS = 500;

export async function GET(request: Request) {
  if (!isAdminRequest()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const url = new URL(request.url);
  const run = url.searchParams.get("run");
  const email = (url.searchParams.get("email") ?? "").trim();

  if (run) {
    const id = Number(run);
    if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Bad run id" }, { status: 400 });
    const [rows, hidden] = await Promise.all([loadRunRecipients(id), loadHiddenPeople()]);
    if (!rows) return NextResponse.json({ error: "Couldn't read the send log." }, { status: 500 });
    return NextResponse.json({
      recipients: rows.map((r) => ({ email: r.email, status: r.status, at: r.at, excluded: isExcluded(r.email, hidden) })),
    });
  }

  if (email) {
    if (email.length < 3) return NextResponse.json({ error: "Type at least 3 characters" }, { status: 400 });
    const [rows, { runs }] = await Promise.all([loadPersonSends(email), loadRuns()]);
    if (!rows) return NextResponse.json({ error: "Couldn't read the send log." }, { status: 500 });
    const runOf = runIndex(runs);
    return NextResponse.json({
      truncated: rows.length > MAX_PERSON_ROWS,
      sends: rows.slice(0, MAX_PERSON_ROWS).map((r) => {
        const info = runOf(r);
        return { email: r.email, status: r.status, at: r.at ?? info?.at ?? null, subject: info?.subject ?? "", campaignKey: r.campaignKey, runId: info?.id ?? r.runId };
      }),
    });
  }

  return NextResponse.json({ error: "Pass ?run=<id> or ?email=<address>" }, { status: 400 });
}
