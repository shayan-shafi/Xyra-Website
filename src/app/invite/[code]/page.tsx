import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isPhoneUserAgent } from "@/lib/handoff";
import InviteCta from "./InviteCta";
import StartButton from "@/components/StartButton";
import { APP_ORIGIN, cleanInviteCode, lookupInvite, type InviteInfo } from "@/lib/appInvite";
import { supabaseAppAdmin } from "@/lib/supabaseAppAdmin";
import { SITE_OG_IMAGE } from "@/lib/site";

// xyra.dev/invite/<code>: a friend's personal invite (the app's invite_codes),
// an org/shared promo code (promo_codes via invite_lookup, e.g. FRIENDWEEK, the
// one Email Ops hands people who don't have an account yet: +50 memories), or a
// shared trial code (trial_codes). Join on the web with the code carried along.
// A friend's code = 200 free memories instead of 100 (refer a friend,
// 2026-12-03; was 150): the app's redeem_invite. Once the friend has saved 10,
// the sender gets 200 more (up to 10 friends). A trial code still waits in the
// upgrade card as free days. An org's promo code (AGENTICUIUC,
// ACMSIGCHI, ...) reads the same way with the org's name: +bonus memories,
// redeemed by the same redeem_invite at sign-up (2026-11-30).

export const dynamic = "force-dynamic";

// A club's link (2026-11-30) previews as a welcome to its members, in Discord
// or iMessage; every other link keeps the friend's-invite preview. A partner's
// code (QUWA, handed out at QUWA Labs' table, 2026-12-02) thanks the partner.
export async function generateMetadata({ params }: { params: { code: string } }): Promise<Metadata> {
  const code = cleanInviteCode(params.code);
  const info = code ? await lookupInvite(code) : null;
  const club = info?.club ? info : null;
  const partner = info?.sponsor ? info : null;
  const title = partner ? `${100 + (partner.bonus ?? 50)} free memories on xyra, thanks to ${partner.firstName}` : club ? `welcome to xyra, ${club.firstName}` : "you're invited to xyra";
  const description = partner
    ? `your free brain holds ${100 + (partner.bonus ?? 50)} memories instead of 100. no card.`
    : club
    ? `${club.firstName} members get ${100 + (club.bonus ?? 50)} free memories instead of 100.`
    : `${info?.firstName ? `${info.firstName.toLowerCase()} invited you` : "a friend invited you"} to xyra. your free brain starts with ${100 + (info?.bonus ?? 100)} memories instead of 100.`;
  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: { title, description, type: "website", siteName: "xyra", images: [SITE_OG_IMAGE] },
    twitter: { card: "summary_large_image", title, description, images: [SITE_OG_IMAGE] },
  };
}

const serif = "font-[family-name:var(--font-playfair)]";
const body = "font-[family-name:var(--font-eb-garamond)]";
const mono = "font-[family-name:var(--font-jetbrains)]";

export default async function InvitePage({ params, searchParams }: { params: { code: string }; searchParams: { s?: string } }) {
  const code = cleanInviteCode(params.code);
  const personal: InviteInfo | null = code ? await lookupInvite(code) : null;
  const info: InviteInfo | null = personal ?? (code ? await trialCode(code) : null);
  // A pasted link with junk stuck on the end (/invite/FOUNDERS100]Or, from a
  // markdown typo, Dec 2026) cleans to a code that doesn't exist: send it to
  // the code before the junk when that one is real.
  if (!info) {
    const head = cleanInviteCode(safeDecode(params.code).match(/^[A-Za-z0-9]+/)?.[0] ?? "");
    if (head && head !== code && ((await lookupInvite(head)) || (await trialCode(head)))) {
      redirect(`/invite/${head}${searchParams?.s === "qr" ? "?s=qr" : ""}`);
    }
  }
  const who = info?.firstName || "a friend";
  const named = info?.org ? who : cap(who);
  // A friend's link = +100 (200 free); an org code says its own bonus.
  const bonus = personal?.bonus ?? (personal?.org ? 50 : 100);
  const days = info?.days ?? 7;
  const freeLine = personal?.sponsor
    ? `${who} partners with xyra, so your free brain starts at ${100 + bonus} memories instead of 100. No card.`
    : personal?.club
    ? `As a member of ${who}, your free brain holds ${100 + bonus} memories instead of 100. No card.`
    : personal
    ? `Your free brain starts with ${100 + bonus} memories instead of 100. No card.`
    : days === 7 ? "Free up to 100 memories, plus a week of unlimited on us. No card." : `Free up to 100 memories, plus ${days} days of unlimited on us. No card.`;
  // ?s=qr = scanned from a printed flyer (the QUWA Labs one, 2026-12-02); counted apart from typed or shared links.
  const qr = searchParams?.s === "qr";
  const phoneUa = isPhoneUserAgent(headers().get("user-agent"));

  return (
    <div className="min-h-screen bg-white flex flex-col items-center justify-center px-6">
      <div className="max-w-md w-full text-center">
        <div className="flex items-center justify-center mb-12">
          <span className={`${serif} text-4xl font-semibold text-black`}>xyra</span>
        </div>

        {!code || !info ? (
          <>
            <h1 className={`${serif} text-3xl sm:text-4xl font-medium text-black tracking-tight`}>
              That invite link doesn&apos;t look right.
            </h1>
            <p className={`${body} text-lg text-black/50 mt-4 leading-relaxed`}>
              Check the link with whoever sent it, or just start your brain.
            </p>
            {/* StartButton: a phone gets the send-it-to-my-laptop sheet, never sign-up */}
            <StartButton from="invite_fallback" label="Start your brain" className={`inline-block mt-8 px-7 py-3 bg-black text-white ${mono} text-xs tracking-widest uppercase`} />
          </>
        ) : !info.open ? (
          <>
            <h1 className={`${serif} text-3xl sm:text-4xl font-medium text-black tracking-tight`}>
              {who === "a friend" || info.org ? "This invite" : `${named}’s invites`} {who === "a friend" || info.org ? "is" : "are"} all used up.
            </h1>
            <p className={`${body} text-lg text-black/50 mt-4 leading-relaxed`}>
              You can still start your brain.
            </p>
            {/* StartButton: a phone gets the send-it-to-my-laptop sheet, never sign-up */}
            <StartButton from="invite_fallback" label="Start your brain" className={`inline-block mt-8 px-7 py-3 bg-black text-white ${mono} text-xs tracking-widest uppercase`} />
          </>
        ) : (
          <>
            <h1 className={`${serif} text-3xl sm:text-4xl font-medium text-black tracking-tight`}>
              {info.sponsor ? (
                <>{100 + bonus} free memories,<br /><span className="italic">thanks to {who}.</span></>
              ) : info.club ? (
                <>Welcome to xyra,<br /><span className="italic">{who}.</span></>
              ) : (
                <>{who === "a friend" ? "You're invited" : `${named} invited you`}<br /><span className="italic">to xyra.</span></>
              )}
            </h1>
            <p className={`${body} text-lg text-black/50 mt-4 leading-relaxed`}>
              {freeLine}{info.club || info.sponsor ? "" : " Start now."}
            </p>
            <div className={`mt-10 inline-block border border-black/15 px-6 py-3 ${mono} text-lg tracking-[0.3em] text-black`}>
              {code}
            </div>
            <InviteCta
              code={code}
              href={`${APP_ORIGIN}/create-account?invite=${encodeURIComponent(code)}&src=${qr ? "site_invite_qr" : "site_invite"}`}
              label={info.club || info.sponsor ? "Join xyra" : "Accept invite"}
              qr={qr}
              // Phones always get the email-me-the-link form (xyra is set up on a laptop):
              // friend's invites, clubs and partners alike.
              phoneAtFirst={phoneUa}
              cap={100 + bonus}
            />
            <p className={`${body} text-sm text-black/40 mt-6 leading-relaxed`}>
              {personal
                ? `Your ${bonus} extra memories are added when you make your account.${info.org ? ` Already on xyra? Type ${code} under “have a code?” in the upgrade card.` : ` Once you've saved 10 (connecting your AI is the fastest way), ${info.firstName ? named : "your friend"} gets 200 more too.`}`
                : <>Your code waits in the upgrade card, so your week of unlimited starts when you want it. If it isn&apos;t there, type {code} under &ldquo;have a code?&rdquo;.</>}
            </p>
          </>
        )}

        <p className={`${body} text-sm text-black/30 mt-10`}>
          xyra, the outlet for your ambitious mind.
        </p>
      </div>
    </div>
  );
}

function cap(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

// A shared trial code (no inviter, no use cap), read with the app's service
// role since trial_codes has no public policy. Shown as an open invite.
function safeDecode(v: string): string {
  try { return decodeURIComponent(v); } catch { return v; }
}

async function trialCode(code: string): Promise<InviteInfo | null> {
  if (!supabaseAppAdmin) return null;
  const { data } = await supabaseAppAdmin.from("trial_codes").select("days").eq("code", code).eq("active", true).maybeSingle();
  return data ? { firstName: "", open: true, days: data.days as number } : null;
}
