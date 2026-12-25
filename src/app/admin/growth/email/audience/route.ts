import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminApiAuth";
import { isValidEmail } from "@/lib/emailValidation";
import { loadHiddenPeople } from "@/lib/hiddenPeople";
import { loadOptOuts } from "@/lib/emailOptOuts";
import { isExcluded } from "@/lib/teamAccounts";
import { AUDIENCES, buildAudience, isAudienceKey, lastEmailedByEmail, parseSkipDays } from "../audiences";
import { loadAccounts, loadRuns, loadSendRows, loadWaitlist } from "../history";

// READ-ONLY: a built-in audience for the Who step.
//   GET ?key=waitlist-no-account&skipDays=14
// Returns the people (email + name) to load into the list. It never sends:
// loading only fills the list, and the send route re-checks everyone.
// Team / test / hidden people are always left out (the send route too).

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isAdminRequest()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const url = new URL(request.url);
  const key = url.searchParams.get("key");
  if (!isAudienceKey(key)) return NextResponse.json({ error: "Unknown audience" }, { status: 400 });
  const skipDays = parseSkipDays(url.searchParams.get("skipDays"));

  const [accounts, waitlist, hidden, rows, { runs, error: runsError }, optOuts] = await Promise.all([
    loadAccounts(),
    loadWaitlist(),
    loadHiddenPeople(),
    loadSendRows(),
    loadRuns(),
    loadOptOuts(),
  ]);
  if (!optOuts) return NextResponse.json({ error: "Couldn't read who opted out." }, { status: 503 });
  // Without the accounts we can't tell who made one, so don't guess.
  if (!accounts) return NextResponse.json({ error: "Can't read app accounts here (APP_SUPABASE_SERVICE_ROLE_KEY), so can't tell who has one." }, { status: 503 });
  if (key === "waitlist-no-account" && !waitlist) return NextResponse.json({ error: "Couldn't read the waitlist." }, { status: 500 });
  if (skipDays > 0 && (!rows || runsError)) return NextResponse.json({ error: "Couldn't read who was emailed lately. Set the days to 0 to load anyway." }, { status: 500 });

  const result = buildAudience({
    key,
    accounts,
    waitlist: waitlist ?? [],
    excluded: (email, userId) => isExcluded(email, hidden, userId),
    optedOut: new Set(optOuts.map((o) => o.email)),
    valid: isValidEmail,
    lastSent: lastEmailedByEmail(rows ?? [], runs),
    skipDays,
    now: Date.now(),
  });
  return NextResponse.json({ key, label: AUDIENCES.find((a) => a.key === key)!.label, skipDays, ...result });
}
