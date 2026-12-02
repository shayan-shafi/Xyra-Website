// Who counts as "us". ONE rule for every admin tab (Analytics, Funnel,
// Referrals, Users, Retention, Changelog) so a team or test account is left
// out of all of them or none. Pure (no server imports), so tests can load it.
//
//   team  – @xyraconsult.com, plus RETENTION_INTERNAL_EMAILS="a@x.com,b@y.com"
//   test  – QA runs, smoke tests, demo seeds: "test" anywhere, @example.com,
//           @xyra.dev, @xyraapp.test, shayan+anything

const INTERNAL_DOMAINS = ["xyraconsult.com"];
const INTERNAL_EMAILS = new Set(
  (process.env.RETENTION_INTERNAL_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean),
);

export const isInternal = (email: string) => INTERNAL_EMAILS.has(email) || INTERNAL_DOMAINS.some((d) => email.endsWith(`@${d}`));

export const TEST_EMAIL = /test|@example\.com$|@xyra\.dev$|@xyraapp\.test$|^shayan\+/i;

export const isTeamOrTest = (email: string) => {
  const e = email.trim().toLowerCase();
  return isInternal(e) || TEST_EMAIL.test(e);
};
