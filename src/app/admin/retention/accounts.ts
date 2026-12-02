// Who counts as "us". One rule for the Users and Retention tabs so a team or
// test account is excluded from both or neither. Pure (no server imports), so
// tests can load it.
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
