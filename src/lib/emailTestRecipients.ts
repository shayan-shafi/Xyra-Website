import { isValidEmail } from "@/lib/emailValidation";
import { isTeamInbox } from "@/lib/teamAccounts";

// Who a TEST send goes to: GROWTH_EMAIL_TEST_RECIPIENTS (else the analytics /
// daily digest lists), keeping only valid addresses on the team's own work
// domain. Test sends only ever reach the founders (Cole 2026-12-03: "just me
// and Shay"), whatever else the env var lists. Shared by Email Ops' test send
// and the Snapshot page's investor-update test send.

export function internalTestRecipients(): string[] {
  const raw =
    process.env.GROWTH_EMAIL_TEST_RECIPIENTS ||
    process.env.ANALYTICS_REPORT_RECIPIENTS ||
    process.env.DAILY_SIGNUPS_RECIPIENTS ||
    "";
  return raw
    .split(",")
    .map((e) => e.trim())
    .filter((e) => isValidEmail(e) && isTeamInbox(e));
}
