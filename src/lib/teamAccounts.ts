// Who counts as "us". ONE rule for every admin tab (Analytics, Funnel,
// Referrals, Users, Retention, Changelog, Email Ops) so a team or test account
// is left out of all of them or none. Pure (no server imports), so tests can
// load it.
//
//   team   – @xyraconsult.com, plus RETENTION_INTERNAL_EMAILS="a@x.com,b@y.com"
//   test   – QA runs, smoke tests, demo seeds: "test" anywhere, @example.com,
//            @xyra.dev, @xyraapp.test, shayan+anything, and Shayan's test
//            inboxes (@xyra.now, @puppy.tools, @xrpdomains.xyz, @xrplre.quest,
//            shayanshafi@gmail.com, puppygamingdev@gmail.com)
//   hidden – anyone an admin hid by hand (Users → Hide from stats), kept in the
//            site table admin_hidden_people. The server loads it with
//            loadHiddenPeople() (src/lib/hiddenPeople.ts) and passes it here.
//
// Use isExcluded(email, hidden, userId) everywhere. isTeamOrTest is only the
// address part of the rule.

const INTERNAL_DOMAINS = ["xyraconsult.com"];
const INTERNAL_EMAILS = new Set(
  (process.env.RETENTION_INTERNAL_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean),
);

/** A founders' work inbox: the only place "Send test" may go. */
export const isTeamInbox = (email: string) => INTERNAL_DOMAINS.some((d) => email.trim().toLowerCase().endsWith(`@${d}`));

export const isInternal = (email: string) => INTERNAL_EMAILS.has(email) || INTERNAL_DOMAINS.some((d) => email.endsWith(`@${d}`));

export const TEST_EMAIL =
  /test|@example\.com$|@xyra\.dev$|@xyraapp\.test$|^shayan\+|@xyra\.now$|@puppy\.tools$|@xrpdomains\.xyz$|@xrplre\.quest$|^shayanshafi@gmail\.com$|^puppygamingdev@gmail\.com$/i;

export const isTeamOrTest = (email: string) => {
  const e = email.trim().toLowerCase();
  return isInternal(e) || TEST_EMAIL.test(e);
};

/** People hidden by hand: lowercased emails, plus app user ids when known. */
export type HiddenSet = { emails: ReadonlySet<string>; userIds: ReadonlySet<string> };

export const NO_HIDDEN: HiddenSet = { emails: new Set<string>(), userIds: new Set<string>() };

/** Hidden by hand (not by the address rule)? */
export function isHidden(email: string | null | undefined, hidden: HiddenSet | null | undefined, userId?: string | null): boolean {
  if (!hidden) return false;
  const e = (email ?? "").trim().toLowerCase();
  return (!!e && hidden.emails.has(e)) || (!!userId && hidden.userIds.has(userId));
}

/** THE rule: team, test, or hidden by hand. Left out of every number and every real send. */
export function isExcluded(email: string | null | undefined, hidden?: HiddenSet | null, userId?: string | null): boolean {
  const e = (email ?? "").trim().toLowerCase();
  return (!!e && isTeamOrTest(e)) || isHidden(e, hidden, userId);
}
