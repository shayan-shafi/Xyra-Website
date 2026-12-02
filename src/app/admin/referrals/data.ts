import { supabaseAppAdmin } from "@/lib/supabaseAppAdmin";
import { fetchAll } from "@/lib/fetchAll";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

// Data layer for /admin/referrals (2026-11-30): who is bringing who into xyra.
// Everything is read from the APP's database; nothing new is stored.
//
//   invite_codes / invite_redemptions   a person's own invite link (10 each);
//                                       a friend who joins with it gets +50 memories
//   promo_codes / promo_redemptions     shared codes (clubs, FRIENDWEEK): +bonus memories
//   trial_codes / trial_redemptions     older shared codes: days of unlimited via Stripe
//   auth.users user_metadata            invite_code carried at sign-up, and what
//                                       happened to it (invite_redeemed)
//
// Invite page funnel (2026-12-02, the QUWA Labs flyer) also reads the SITE db:
//   analytics_events  invite_view (qr = scanned from the flyer) / invite_join_click /
//                     handoff_success on xyra.dev/invite/<CODE>
//   handoff_requests  phones that asked for the link by email (invite_code)
// and, per account, the app's agent_tokens (connected an AI) + memory_usage_all.

const INTERNAL_DOMAINS = ["xyraconsult.com"];
const INTERNAL_EMAILS = new Set(
  (process.env.RETENTION_INTERNAL_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean),
);
const isInternal = (email: string) => INTERNAL_EMAILS.has(email) || INTERNAL_DOMAINS.some((d) => email.endsWith(`@${d}`));

export type Person = { id: string; name: string | null; email: string; joinedAt: string | null; internal: boolean };

export type InviterRow = {
  person: Person;
  code: string;
  maxUses: number;
  joined: number;
  left: number;
  lastJoinAt: string | null;
  friends: Person[];
};

export type JoinRow = {
  at: string;
  person: Person;
  kind: "friend" | "promo" | "trial";
  via: string; // inviter's name/email, the promo label, or the trial code's days
  code: string;
  gives: string;
};

export type CodeRow = {
  code: string;
  kind: "promo" | "trial";
  label: string;
  gives: string;
  uses: number;
  cap: number | null;
  active: boolean;
  lastUsedAt: string | null;
};

export type FunnelPerson = { person: Person; path: string; ais: string[]; memories: number; bonus: boolean };

export type InviteFunnel = {
  code: string;
  label: string;
  visitors: number; // unique visitors on xyra.dev/invite/<CODE>
  qrVisitors: number; // of those, came from the flyer QR (?s=qr)
  phoneVisitors: number;
  laptopVisitors: number;
  joinClicks: number; // laptops that tapped Join xyra (unique visitors)
  emailsAsked: number; // phones that left an email for the link
  openedOnLaptop: number; // of those, opened the emailed link on a laptop
  accounts: number; // accounts that signed up carrying the code
  bonusApplied: number; // the code's bonus recorded (promo_redemptions)
  connectedAi: number; // accounts with a connected AI (agent token)
  firstSeen: string | null;
  people: FunnelPerson[];
};

export type UnclaimedRow = { person: Person; code: string; outcome: string };

export type ReferralsData = {
  linksMade: number;
  inviters: number;
  friendJoins: number;
  promoJoins: number;
  trialJoins: number;
  inviterRows: InviterRow[];
  joins: JoinRow[];
  codes: CodeRow[];
  unclaimed: UnclaimedRow[];
  funnels: InviteFunnel[];
};

type AuthUser = { id: string; email?: string; created_at: string; user_metadata?: Record<string, unknown> };

async function authUsers(): Promise<AuthUser[]> {
  const app = supabaseAppAdmin!;
  const all: AuthUser[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await app.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) {
      console.error("admin/referrals/listUsers:", error.message);
      break;
    }
    all.push(...(data.users as AuthUser[]));
    if (data.users.length < 1000) break;
  }
  return all;
}

const maxStr = (a: string | null, b: string) => (!a || b > a ? b : a);

export async function fetchReferralsData(): Promise<ReferralsData | null> {
  const app = supabaseAppAdmin;
  if (!app) return null;

  const [users, profiles, inviteCodes, inviteRedemptions, promoCodes, promoRedemptions, trialCodes, trialRedemptions] = await Promise.all([
    authUsers(),
    fetchAll<{ auth_id: string | null; name: string | null }>((f, t) => app.from("users").select("auth_id, name").range(f, t), "referrals/users"),
    fetchAll<{ user_id: string; code: string; max_uses: number }>((f, t) => app.from("invite_codes").select("user_id, code, max_uses").range(f, t), "referrals/invite_codes"),
    fetchAll<{ invitee_id: string; inviter_id: string | null; code: string; redeemed_at: string }>((f, t) =>
      app.from("invite_redemptions").select("invitee_id, inviter_id, code, redeemed_at").range(f, t), "referrals/invite_redemptions"),
    fetchAll<{ code: string; label: string; bonus_memories: number; max_uses: number | null; active: boolean; sponsor?: boolean }>((f, t) =>
      app.from("promo_codes").select("code, label, bonus_memories, max_uses, active, sponsor").range(f, t), "referrals/promo_codes"),
    fetchAll<{ user_id: string; code: string; redeemed_at: string }>((f, t) =>
      app.from("promo_redemptions").select("user_id, code, redeemed_at").range(f, t), "referrals/promo_redemptions"),
    fetchAll<{ code: string; days: number; active: boolean }>((f, t) => app.from("trial_codes").select("code, days, active").range(f, t), "referrals/trial_codes"),
    fetchAll<{ user_id: string; code: string; days: number; redeemed_at: string }>((f, t) =>
      app.from("trial_redemptions").select("user_id, code, days, redeemed_at").range(f, t), "referrals/trial_redemptions"),
  ]);

  const nameOf = new Map<string, string>();
  for (const p of profiles) if (p.auth_id && p.name?.trim()) nameOf.set(p.auth_id, p.name.trim());
  const people = new Map<string, Person>();
  for (const u of users) {
    const email = (u.email ?? "").toLowerCase();
    const metaName = typeof u.user_metadata?.name === "string" ? (u.user_metadata.name as string).trim() : "";
    people.set(u.id, { id: u.id, name: nameOf.get(u.id) ?? (metaName || null), email, joinedAt: u.created_at, internal: isInternal(email) });
  }
  const person = (id: string | null): Person =>
    (id && people.get(id)) || { id: id ?? "", name: null, email: id ? "(deleted account)" : "(unknown)", joinedAt: null, internal: false };
  const short = (p: Person) => p.name || p.email;

  // ── Inviters (own invite links) ──────────────────────────────────────────
  const byInviter = new Map<string, typeof inviteRedemptions>();
  for (const r of inviteRedemptions) {
    if (!r.inviter_id) continue;
    const list = byInviter.get(r.inviter_id) ?? [];
    list.push(r);
    byInviter.set(r.inviter_id, list);
  }
  const inviterRows: InviterRow[] = inviteCodes
    .filter((c) => byInviter.has(c.user_id))
    .map((c) => {
      const reds = byInviter.get(c.user_id) ?? [];
      return {
        person: person(c.user_id),
        code: c.code,
        maxUses: c.max_uses,
        joined: reds.length,
        left: Math.max(c.max_uses - reds.length, 0),
        lastJoinAt: reds.reduce<string | null>((m, r) => maxStr(m, r.redeemed_at), null),
        friends: reds.sort((a, b) => b.redeemed_at.localeCompare(a.redeemed_at)).map((r) => person(r.invitee_id)),
      };
    })
    .sort((a, b) => b.joined - a.joined || (b.lastJoinAt ?? "").localeCompare(a.lastJoinAt ?? ""));

  // ── Every join that came with a code, newest first ───────────────────────
  const promoByCode = new Map(promoCodes.map((p) => [p.code, p]));
  const joins: JoinRow[] = [
    ...inviteRedemptions.map((r) => ({
      at: r.redeemed_at,
      person: person(r.invitee_id),
      kind: "friend" as const,
      via: r.inviter_id ? short(person(r.inviter_id)) : "(deleted account)",
      code: r.code,
      gives: "+50 memories",
    })),
    ...promoRedemptions.map((r) => ({
      at: r.redeemed_at,
      person: person(r.user_id),
      kind: "promo" as const,
      via: promoByCode.get(r.code)?.label ?? r.code,
      code: r.code,
      gives: `+${promoByCode.get(r.code)?.bonus_memories ?? 50} memories`,
    })),
    ...trialRedemptions.map((r) => ({
      at: r.redeemed_at,
      person: person(r.user_id),
      kind: "trial" as const,
      via: "trial code",
      code: r.code,
      gives: `${r.days} days unlimited`,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  // ── Shared codes ─────────────────────────────────────────────────────────
  const usesOf = (rows: { code: string; redeemed_at: string }[], code: string) => {
    const mine = rows.filter((r) => r.code === code);
    return { uses: mine.length, last: mine.reduce<string | null>((m, r) => maxStr(m, r.redeemed_at), null) };
  };
  const codes: CodeRow[] = [
    ...promoCodes.map((p) => {
      const u = usesOf(promoRedemptions, p.code);
      return { code: p.code, kind: "promo" as const, label: p.label, gives: `+${p.bonus_memories} memories`, uses: u.uses, cap: p.max_uses, active: p.active, lastUsedAt: u.last };
    }),
    ...trialCodes.map((t) => {
      const u = usesOf(trialRedemptions, t.code);
      return { code: t.code, kind: "trial" as const, label: "trial", gives: `${t.days} days unlimited`, uses: u.uses, cap: null, active: t.active, lastUsedAt: u.last };
    }),
  ].sort((a, b) => Number(b.active) - Number(a.active) || b.uses - a.uses || a.code.localeCompare(b.code));

  // ── Codes carried at sign-up that never turned into a bonus ──────────────
  const claimed = new Set([...inviteRedemptions.map((r) => r.invitee_id), ...promoRedemptions.map((r) => r.user_id), ...trialRedemptions.map((r) => r.user_id)]);
  const OUTCOME: Record<string, string> = {
    bad_code: "not a friend or promo code (a trial code waits in the upgrade card)",
    own_code: "their own code",
    already: "already had one",
    used_up: "inviter was out of invites",
    too_old: "account older than 2 weeks",
  };
  const unclaimed: UnclaimedRow[] = users
    .filter((u) => typeof u.user_metadata?.invite_code === "string" && !claimed.has(u.id))
    .map((u) => {
      const why = String(u.user_metadata?.invite_redeemed ?? "");
      return { person: person(u.id), code: String(u.user_metadata?.invite_code), outcome: OUTCOME[why] ?? (why ? why : "not tried yet (hasn't opened the workspace)") };
    })
    .sort((a, b) => (b.person.joinedAt ?? "").localeCompare(a.person.joinedAt ?? ""));

  const funnels = await inviteFunnels(users, promoCodes, promoRedemptions, person);

  return {
    linksMade: inviteCodes.length,
    inviters: inviterRows.length,
    friendJoins: inviteRedemptions.length,
    promoJoins: promoRedemptions.length,
    trialJoins: trialRedemptions.length,
    inviterRows,
    joins,
    codes,
    unclaimed,
    funnels,
  };
}

// ── Invite page funnel: scan → tap → account → connected an AI ────────────
type EventRow = { visitor_id: string; event_name: string; path: string | null; created_at: string; metadata: Record<string, unknown> | null };

async function inviteFunnels(
  users: AuthUser[],
  promoCodes: { code: string; label: string; sponsor?: boolean }[],
  promoRedemptions: { user_id: string; code: string }[],
  person: (id: string | null) => Person,
): Promise<InviteFunnel[]> {
  const app = supabaseAppAdmin!;
  const site = supabaseAdmin;
  const [events, handoffs, tokens, usage] = await Promise.all([
    site
      ? fetchAll<EventRow>((f, t) =>
          site.from("analytics_events").select("visitor_id, event_name, path, created_at, metadata")
            .in("event_name", ["invite_view", "invite_join_click", "handoff_success"]).like("path", "/invite/%").range(f, t), "referrals/invite_events")
      : Promise.resolve([] as EventRow[]),
    site
      ? fetchAll<{ invite_code: string; laptop_opened_at: string | null }>((f, t) =>
          site.from("handoff_requests").select("invite_code, laptop_opened_at").not("invite_code", "is", null).range(f, t), "referrals/handoff_invites")
      : Promise.resolve([] as { invite_code: string; laptop_opened_at: string | null }[]),
    fetchAll<{ user_id: string; name: string | null }>((f, t) => app.from("agent_tokens").select("user_id, name").range(f, t), "referrals/agent_tokens"),
    fetchAll<{ user_id: string; total: number }>((f, t) => app.rpc("memory_usage_all").range(f, t), "referrals/memory_usage_all"),
  ]);

  const codeOf = (e: EventRow) => {
    const m = e.metadata ?? {};
    const c = typeof m.code === "string" ? m.code : (e.path ?? "").split("/")[2]?.split("?")[0] ?? "";
    return c.toUpperCase();
  };
  const ais = new Map<string, Set<string>>();
  for (const t of tokens) {
    const s = ais.get(t.user_id) ?? new Set<string>();
    s.add((t.name ?? "an ai").toLowerCase());
    ais.set(t.user_id, s);
  }
  const memories = new Map(usage.map((u) => [u.user_id, Number(u.total) || 0]));
  const redeemed = new Set(promoRedemptions.map((r) => `${r.code}:${r.user_id}`));

  const codes = new Set<string>([
    ...promoCodes.filter((p) => p.sponsor).map((p) => p.code),
    ...events.map(codeOf),
    ...handoffs.map((h) => h.invite_code),
  ]);
  const labelOf = new Map(promoCodes.map((p) => [p.code, p.label]));

  return [...codes].filter((c) => labelOf.has(c)).map((code) => {
    const mine = events.filter((e) => codeOf(e) === code);
    const views = mine.filter((e) => e.event_name === "invite_view");
    const uniq = (rows: EventRow[]) => new Set(rows.map((e) => e.visitor_id)).size;
    const dev = (e: EventRow) => (e.metadata?.device === "phone" ? "phone" : "laptop");
    const mineHandoffs = handoffs.filter((h) => h.invite_code === code);
    const accountsWith = users.filter((u) => String(u.user_metadata?.invite_code ?? "").toUpperCase() === code || redeemed.has(`${code}:${u.id}`));
    const people: FunnelPerson[] = accountsWith
      .map((u) => {
        const src = String(u.user_metadata?.signup_src ?? "");
        const path = src === "site_handoff" ? "phone → emailed link" : src === "site_invite_qr" ? "scanned on a laptop" : src.startsWith("site_invite") ? "invite link on a laptop" : "typed the code";
        return { person: person(u.id), path, ais: [...(ais.get(u.id) ?? [])], memories: memories.get(u.id) ?? 0, bonus: redeemed.has(`${code}:${u.id}`) };
      })
      .sort((a, b) => (b.person.joinedAt ?? "").localeCompare(a.person.joinedAt ?? ""));
    return {
      code,
      label: labelOf.get(code) ?? code,
      visitors: uniq(views),
      qrVisitors: uniq(views.filter((e) => e.metadata?.qr === true)),
      phoneVisitors: uniq(views.filter((e) => dev(e) === "phone")),
      laptopVisitors: uniq(views.filter((e) => dev(e) === "laptop")),
      joinClicks: uniq(mine.filter((e) => e.event_name === "invite_join_click")),
      emailsAsked: mineHandoffs.length,
      openedOnLaptop: mineHandoffs.filter((h) => h.laptop_opened_at).length,
      accounts: accountsWith.length,
      bonusApplied: people.filter((p) => p.bonus).length,
      connectedAi: people.filter((p) => p.ais.length > 0).length,
      firstSeen: views.reduce<string | null>((m, e) => (!m || e.created_at < m ? e.created_at : m), null),
      people,
    };
  }).sort((a, b) => b.visitors - a.visitors || b.accounts - a.accounts);
}
