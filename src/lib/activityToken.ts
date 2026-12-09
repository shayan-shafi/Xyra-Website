import { timingSafeEqual } from "node:crypto";

// Bearer check for POST /api/activity-log: the header must carry exactly
// ACTIVITY_LOG_TOKEN, compared in constant time. No token set → nobody gets in.

export function activityTokenMatches(header: string | null | undefined, secret: string | undefined): boolean {
  if (!secret) return false;
  const got = (header ?? "").replace(/^Bearer\s+/i, "").trim();
  const a = Buffer.from(got);
  const b = Buffer.from(secret);
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}
