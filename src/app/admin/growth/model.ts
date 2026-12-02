import type { GrowthUser } from "./data";

// Where each waitlist person stands, one word each. Pure; used by the server
// view (tiles, Do this) and the client candidates table, so they always agree.
//
//   in        has an app account (they're in, whatever alpha_status says)
//   invited   alpha_status invited/selected, or an invite was sent
//   declined  alpha_status declined
//   waiting   applied through /apply, not invited yet  ← the queue
//   waitlist  everyone else

export type CandidateStatus = "in" | "invited" | "declined" | "waiting" | "waitlist";

export const STATUS: Record<CandidateStatus, { label: string; tone: "good" | "accent" | "neutral" | "warn"; rank: number }> = {
  waiting: { label: "waiting", tone: "warn", rank: 0 },
  invited: { label: "invited", tone: "accent", rank: 1 },
  in: { label: "in xyra", tone: "good", rank: 2 },
  waitlist: { label: "waitlist", tone: "neutral", rank: 3 },
  declined: { label: "declined", tone: "neutral", rank: 4 },
};

export function candidateStatus(u: Pick<GrowthUser, "hasAccount" | "alphaStatus" | "alphaInvitedAt" | "alphaAppliedAt">): CandidateStatus {
  if (u.hasAccount) return "in";
  const s = (u.alphaStatus ?? "").toLowerCase();
  if (s === "invited" || s === "selected" || u.alphaInvitedAt) return "invited";
  if (s === "declined") return "declined";
  if (u.alphaAppliedAt) return "waiting";
  return "waitlist";
}

/** Invited or already in. */
export const isInvited = (s: CandidateStatus) => s === "invited" || s === "in";

/** Referrers worth inviting: this many reward referrals and not invited yet. */
export const TOP_REFERRER_MIN = 3;
export const WAIT_DAYS = 7;

/** Segments of the candidates table (also the ?view= values Do-this links use). */
export type View = "all" | "waiting" | "applied" | "invited" | "referrers";
export const VIEWS: View[] = ["all", "waiting", "applied", "invited", "referrers"];

export function inView(u: GrowthUser, s: CandidateStatus, v: View): boolean {
  switch (v) {
    case "waiting":
      return s === "waiting";
    case "applied":
      return !!u.alphaAppliedAt;
    case "invited":
      return isInvited(s);
    case "referrers":
      return u.referralCount >= TOP_REFERRER_MIN && !isInvited(s) && s !== "declined";
    default:
      return true;
  }
}

/** "search · google" → channel "search" (for SourceBadge colour). */
export const channelOf = (source: string) => source.split(" · ")[0];
