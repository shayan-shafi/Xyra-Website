// Who counts as "us". ONE rule for every admin tab (Analytics, Funnel,
// Referrals, Codes, Users, Retention, Changelog, Email Ops; Revenue and Feedback
// drop hidden people only) so a team or test account
// is left out of all of them or none. Pure (no server imports), so tests can
// load it.
//
//   team   – @xyraconsult.com, plus RETENTION_INTERNAL_EMAILS="a@x.com,b@y.com"
//   test   – QA runs, smoke tests, demo seeds: "test" anywhere, @example.com,
//            @xyra.dev, @xyraapp.test, shayan+anything, and Shayan's test
//            inboxes (@xyra.now, @puppy.tools, @xrpdomains.xyz, @xrplre.quest,
//            shayanshafi@gmail.com, puppygamingdev@gmail.com)
//   bot    – sign-up scripts' dotted Gmail addresses (BOT_EMAIL), hidden
//            automatically, visits included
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

/**
 * Sign-up bots (2026-12-21): a Gmail address with dots scattered through it
 * (b.ak.er.p.wl.wjiant.ho.n.y@gmail.com). Gmail ignores dots, so scripts use
 * them to make endless "new" addresses; four or more is never a real person's
 * habit. Treated as hidden everywhere (widenHidden), their visits included.
 */
export const BOT_EMAIL = /^[^@]*(?:\.[^@.]*){4,}@(?:gmail|googlemail)\.com$/i;
export const isBotEmail = (email: string | null | undefined) => !!email && BOT_EMAIL.test(email.trim());

export const isTeamOrTest = (email: string) => {
  const e = email.trim().toLowerCase();
  return isInternal(e) || TEST_EMAIL.test(e) || BOT_EMAIL.test(e);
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

// ── Hidden people, everywhere ───────────────────────────────────────────────
// Rule (2026-12-03): once hidden, a person is in NO number, list, chart,
// funnel, leaderboard or rate in /admin. The one exception is the Users
// roster's hidden list, which exists so they can be unhidden. Unlike team and
// test accounts (which some tabs can bring back with "Show team"), hidden
// people are dropped from the data itself, not just flagged.
//
// The hidden list has an email and (usually) an app user id; other tables
// carry only one of them, or a site visitor id. widenHidden() joins them
// through the accounts a loader already read, so every table can be matched:
//   app user id      auth.users id, *.user_id, Stripe metadata.user_id
//   email            lowercased: Stripe customers, waitlist, handoff rows
//   site visitor id  the account's sign-up attribution (ft_vid), and the
//                    visitor_id of handoff_requests rows that are theirs
//   handoff token    sign-up attribution `h`: the phone link they signed up with

export type HiddenScope = HiddenSet & { visitorIds: ReadonlySet<string>; handoffTokens: ReadonlySet<string> };

export const NO_HIDDEN_SCOPE: HiddenScope = { emails: new Set(), userIds: new Set(), visitorIds: new Set(), handoffTokens: new Set() };

type AccountLike = { id: string; email?: string | null; user_metadata?: Record<string, unknown> | null };

const nonEmpty = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Nobody hidden: callers can skip the extra work. */
export const hidesNobody = (h: HiddenSet | null | undefined): boolean => !h || (h.emails.size === 0 && h.userIds.size === 0);

/**
 * The hidden list plus every id that leads back to a hidden person among
 * `accounts`: an account hidden by email adds its user id, one hidden by id
 * adds its email, and both add the site visitor id and handoff token their
 * sign-up carried. Pure.
 */
export function widenHidden(hidden: HiddenSet | null | undefined, accounts: readonly AccountLike[] = []): HiddenScope {
  // Sign-up bots are hidden without anyone pressing Hide (isBotEmail).
  const bots = accounts.filter((a) => isBotEmail(a.email));
  if ((!hidden || hidesNobody(hidden)) && bots.length === 0) return NO_HIDDEN_SCOPE;
  const emails = new Set([...Array.from(hidden?.emails ?? [], (e) => e.trim().toLowerCase()), ...bots.map((a) => a.email!.trim().toLowerCase())]);
  const userIds = new Set(hidden?.userIds ?? []);
  const visitorIds = new Set<string>();
  const handoffTokens = new Set<string>();
  for (const a of accounts) {
    const email = (a.email ?? "").trim().toLowerCase();
    if (!((email && emails.has(email)) || userIds.has(a.id))) continue;
    userIds.add(a.id);
    if (email) emails.add(email);
    const attr = a.user_metadata?.signup_attribution;
    if (attr && typeof attr === "object") {
      const vid = nonEmpty((attr as Record<string, unknown>).ft_vid);
      if (vid) visitorIds.add(vid.toLowerCase());
      const h = nonEmpty((attr as Record<string, unknown>).h);
      if (h) handoffTokens.add(h);
    }
  }
  return { emails, userIds, visitorIds, handoffTokens };
}

/** Adds the visitor ids of handoff_requests rows that are a hidden person's (their email, or the token they signed up with). Pure. */
export function withHandoffVisitors(
  scope: HiddenScope,
  rows: readonly { email?: string | null; token?: string | null; visitor_id?: string | null }[],
): HiddenScope {
  if (hidesNobody(scope)) return scope;
  const visitorIds = new Set(scope.visitorIds);
  for (const r of rows) {
    const email = (r.email ?? "").trim().toLowerCase();
    const theirs = (!!email && scope.emails.has(email)) || (!!r.token && scope.handoffTokens.has(r.token));
    if (theirs && r.visitor_id) visitorIds.add(r.visitor_id.toLowerCase());
  }
  return { ...scope, visitorIds };
}

/** A site visitor id (analytics_events / handoff_requests) that is a hidden person. */
export function isHiddenVisitor(scope: HiddenScope | null | undefined, visitorId: string | null | undefined): boolean {
  return !!scope && !!visitorId && scope.visitorIds.has(visitorId.toLowerCase());
}

/** `rows` minus the ones tied to a hidden person; `keys` reads a row's user id and/or email (either may be missing). */
export function dropHidden<T>(
  rows: readonly T[],
  scope: HiddenSet | null | undefined,
  keys: (r: T) => { userId?: string | null; email?: string | null },
): T[] {
  if (hidesNobody(scope)) return rows.slice();
  return rows.filter((r) => {
    const k = keys(r);
    return !isHidden(k.email, scope, k.userId);
  });
}
