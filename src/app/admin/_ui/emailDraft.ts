// "Draft email" from a Do-this item: the people it names plus a written draft
// for that exact situation, handed to Email Ops to review, edit and send by
// hand. Pure (no imports), so `npm test` loads it, and safe on the server and
// in the browser.
//
// Hand-off: the clicked item writes the recipients to sessionStorage
// RECIPIENTS_KEY (the same key Roster's "Email these" uses) and the playbook
// meta to DRAFT_KEY, then opens /admin/growth/email?playbook=<key>. Email Ops
// fills the Plain Message template with the playbook's subject and body and
// marks it as a draft. It never sends or schedules: the test send, recipient
// check and typed confirm stay exactly as they are.
//
// Voice: Cole writing to one person. lowercase, warm, short, one clear ask,
// "just reply". The greeting ("Hi Sam," or "Hey,") is added per recipient by
// the template, so bodies never name anyone, and no tokens go in the body:
// first_name is the only per-recipient field the sender fills.

export const RECIPIENTS_KEY = "xyra_growth_recipients";
export const DRAFT_KEY = "xyra_growth_draft";
export const DRAFT_TEMPLATE = "plain-message";

export type PlaybookKey =
  | "paying-quiet"
  | "canceling"
  | "churned"
  | "thank-subscriber"
  | "card-failed"
  | "trial"
  | "trial-ending"
  | "checkout"
  | "new-skipped"
  | "new-stuck"
  | "new-not-back"
  | "left-early"
  | "new-no-ai"
  | "winback"
  | "power-thanks"
  | "invited"
  | "thank-inviter"
  | "feedback-reply";

export type Playbook = {
  key: PlaybookKey;
  /** Who it's for, shown on the draft banner in Email Ops. */
  label: string;
  subject: string;
  /** Paragraphs separated by a blank line. No greeting, no sign-off. */
  body: string;
  /** Prefilled "Draft it with AI" prompt, for a reworded version. */
  ai: string;
};

const pb = (key: PlaybookKey, label: string, subject: string, body: string[], ai: string): Playbook => ({ key, label, subject, body: body.join("\n\n"), ai });

export const PLAYBOOKS: Record<PlaybookKey, Playbook> = {
  "paying-quiet": pb(
    "paying-quiet",
    "paying, gone quiet",
    "checking in",
    [
      "i noticed you haven't been in xyra for a bit, so i wanted to check in myself. you're paying for it, and i want to make sure it's actually earning its spot.",
      "what would make xyra more useful for you right now? even a one-line reply helps, i read every one.",
    ],
    "A short personal check-in from Cole to paying users who haven't used xyra in over a week. Ask what would make it more useful for them. One question, reply to this email.",
  ),
  canceling: pb(
    "canceling",
    "canceling",
    "can i ask why?",
    [
      "i saw you're canceling xyra. totally your call, and thank you for giving it a real try.",
      "can i ask what made you decide? if something was missing or broken i'd love to fix it, and if there's anything i can help with before your plan ends, just reply.",
    ],
    "A short note from Cole to a subscriber who set their plan to cancel. Ask why, offer to help or fix what was wrong. No discount, no pressure. Reply to this email.",
  ),
  churned: pb(
    "churned",
    "left their paid plan",
    "quick question",
    [
      "i saw you stopped your xyra plan recently. thanks for trying it, honestly.",
      "can i ask what made you stop? one line is plenty. it goes straight to me and shapes what we fix next.",
    ],
    "A short note from Cole to someone whose paid plan just ended. Ask what made them stop. No pitch, no discount. Reply to this email.",
  ),
  "thank-subscriber": pb(
    "thank-subscriber",
    "new subscribers",
    "thank you",
    [
      "i saw you upgraded xyra and just wanted to say thank you. this early on, it really means a lot.",
      "what do you use xyra for most? i'd love to know, it shapes what we build next.",
    ],
    "A short thank-you from Cole to someone who just started paying for xyra. Ask what they use it for most. Reply to this email.",
  ),
  "card-failed": pb(
    "card-failed",
    "card failed",
    "your xyra payment didn't go through",
    [
      "heads up, the last payment for your xyra plan didn't go through. usually it's just an expired card.",
      "could you update your card when you get a minute? if anything looks off, or you'd rather pause, just reply and i'll sort it out.",
    ],
    "A short, friendly note from Cole: the person's last xyra payment failed. Ask them to update their card, offer help or a pause by replying. Don't include links.",
  ),
  trial: pb(
    "trial",
    "on trial",
    "making your trial stick",
    [
      "you're on your xyra trial, and i want to make sure it actually sticks.",
      "the people who get the most out of it use it once a day for a week, even just a quick voice note about the day ahead.",
      "what are you hoping xyra helps with? reply and i'll tell you the best way to set it up for that.",
    ],
    "A short note from Cole to someone on a xyra trial: help them build a daily habit (one quick voice note a day for a week). Ask what they hope xyra helps with. Reply to this email.",
  ),
  "trial-ending": pb(
    "trial-ending",
    "trial ending this week",
    "your trial ends this week",
    [
      "your xyra trial ends in a few days, so i wanted to check in before it does.",
      "is it useful so far? if something's in the way, or you're not sure it's for you yet, reply and tell me. i'd rather help than have you guess.",
    ],
    "A short check-in from Cole to someone whose xyra trial ends this week. Ask if it's useful, offer help. No pressure. Reply to this email.",
  ),
  checkout: pb(
    "checkout",
    "unfinished checkout",
    "what stopped you?",
    [
      "i saw you started upgrading xyra and didn't finish checkout. no pressure at all, i'm just curious.",
      "was it the price, something confusing, or just timing? reply and let me know, it really helps.",
    ],
    "A short note from Cole to someone who started checkout for xyra and didn't pay. Ask what stopped them. No pressure. Reply to this email.",
  ),
  "new-skipped": pb(
    "new-skipped",
    "new, skipped the tour",
    "the fastest way into xyra",
    [
      "you skipped the tour when you signed up for xyra, which is fair, nobody loves tours.",
      "here's the one-minute version: open xyra, tap the mic, and say what's on your plate this week. it turns that into to-dos and plans for you.",
      "if something got in the way, just reply and tell me.",
    ],
    "A short note from Cole to a new user who skipped the first-run tour and hasn't made anything. Give one tip to get started (tap the mic, say what's on your plate this week). Reply to this email.",
  ),
  "new-stuck": pb(
    "new-stuck",
    "new, nothing saved yet",
    "one tip to get started",
    [
      "thanks for signing up for xyra. your brain is still empty, so here's the one thing that makes it click:",
      "tap the mic and talk for 30 seconds about what's on your plate this week. xyra turns it into to-dos, plans and memories for you.",
      "if anything got in the way, just reply and tell me.",
    ],
    "A short note from Cole to a new user who signed up but hasn't saved anything. One tip to get started (talk for 30 seconds about the week). Reply to this email.",
  ),
  "new-not-back": pb(
    "new-not-back",
    "new, not back since day one",
    "how's xyra going?",
    [
      "you signed up for xyra a couple of days ago and i wanted to check in. did it do what you hoped?",
      "if something got in the way, reply and tell me. and if you haven't really tried it yet, the quickest start is to tap the mic and say what's on your plate today.",
    ],
    "A short check-in from Cole to someone who signed up a day or two ago and hasn't come back. Ask how it's going, one tip. Reply to this email.",
  ),
  "left-early": pb(
    "left-early",
    "signed up, didn't come back",
    "can i ask you something?",
    [
      "you signed up for xyra a couple of weeks ago and i noticed you haven't been back.",
      "can i ask why? was it missing something, confusing, or just not for you? one line is plenty, i read every reply.",
    ],
    "A short note from Cole to someone who signed up about two weeks ago and didn't come back. Ask why. Reply to this email.",
  ),
  "new-no-ai": pb(
    "new-no-ai",
    "no AI connected",
    "connect claude or chatgpt to xyra",
    [
      "one thing that makes xyra a lot more useful: connecting it to the ai you already use.",
      "open xyra on your laptop (app.xyra.dev), go to settings and connect claude or chatgpt. it takes about a minute, and from then on your ai starts every chat knowing what xyra knows about you.",
      "if you get stuck, reply and i'll walk you through it.",
    ],
    "A short how-to from Cole: connect Claude or ChatGPT to xyra (on a laptop at app.xyra.dev, settings, connect). Offer to help by replying.",
  ),
  winback: pb(
    "winback",
    "were active, gone quiet",
    "been a while",
    [
      "you used xyra for a while and then went quiet, and i'd really like to know why.",
      "was something missing, or did it just fall out of the routine? reply and tell me, even one line. i read every one.",
    ],
    "A short note from Cole to someone who used xyra regularly and stopped. Ask why, no pitch. Reply to this email.",
  ),
  "power-thanks": pb(
    "power-thanks",
    "power users",
    "you're one of our most active people",
    [
      "you're one of the people using xyra the most right now, so first: thank you.",
      "i'd love your honest take: what's the one thing you'd change? just reply, i read every one.",
    ],
    "A short thank-you from Cole to one of xyra's most active users. Ask for the one thing they'd change. Reply to this email.",
  ),
  invited: pb(
    "invited",
    "invited, no account yet",
    "your xyra invite is still here",
    [
      "you got an invite to xyra but haven't set up your account yet.",
      "it's free up to 100 memories. get it on iphone, or open app.xyra.dev on your laptop, and you're in.",
      "if you have questions first, just reply.",
    ],
    "A short nudge from Cole to someone invited to xyra who never made an account. Free up to 100 memories, iPhone or app.xyra.dev on a laptop. Reply with questions.",
  ),
  "thank-inviter": pb(
    "thank-inviter",
    "brought friends",
    "thank you for spreading xyra",
    [
      "i saw you've been bringing friends onto xyra. that's honestly the best thing anyone can do for us right now, so thank you.",
      "what made you tell them about it? i'd love to know what clicked.",
    ],
    "A short thank-you from Cole to someone whose invite link brought friends to xyra. Ask what made them share it. Reply to this email.",
  ),
  "feedback-reply": pb(
    "feedback-reply",
    "waiting on a reply to feedback",
    "about your feedback",
    [
      "thanks for sending feedback on xyra, i read it and wanted to get back to you myself.",
      "could you tell me a bit more about what happened, or what you'd want it to do instead? just reply here.",
    ],
    "A short reply from Cole to someone who sent feedback and is waiting to hear back. Thank them and ask for a bit more detail. Reply to this email.",
  ),
};

export const isPlaybookKey = (k: string | null | undefined): k is PlaybookKey => !!k && Object.prototype.hasOwnProperty.call(PLAYBOOKS, k);
export const playbook = (k: string | null | undefined): Playbook | null => (isPlaybookKey(k) ? PLAYBOOKS[k] : null);

/** Roster segment chip → its playbook. Segments that aren't about one message (Uses their AI, Push off…) have none. */
export const ROSTER_PLAYBOOK: Partial<Record<string, PlaybookKey>> = {
  "paying-quiet": "paying-quiet",
  canceling: "canceling",
  trial: "trial",
  "checkout-unfinished": "checkout",
  "new-skipped": "new-skipped",
  "new-stuck": "new-stuck",
  "new-no-ai": "new-no-ai",
  power: "power-thanks",
  winback: "winback",
  stuck: "new-stuck",
  "invited-no-account": "invited",
  "feedback-givers": "feedback-reply",
};

/** Retention 72-hour tracker chip → its playbook. */
export const TRACKER_PLAYBOOK: Partial<Record<string, PlaybookKey>> = {
  quiet: "new-not-back",
  never: "new-stuck",
  oneday: "new-not-back",
  kept: "power-thanks",
};

export type DraftRecipient = { name: string | null; email: string };
/** What a Do-this item carries: who, and which playbook. */
export type EmailDraft = { playbook: PlaybookKey; recipients: DraftRecipient[] };
/** sessionStorage DRAFT_KEY: what Email Ops shows on the draft banner. */
export type DraftMeta = { playbook: PlaybookKey; count: number; at: number };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The people a draft goes to: valid emails only, one row per address, and
 * never anyone flagged internal (team, test or hidden). Callers pass the
 * flag their tab already computes with isExcluded / isTeamOrTest.
 */
export function draftRecipients(people: Array<{ name?: string | null; email?: string | null; internal?: boolean }>): DraftRecipient[] {
  const seen = new Set<string>();
  const out: DraftRecipient[] = [];
  for (const p of people) {
    const email = (p.email ?? "").trim();
    const k = email.toLowerCase();
    if (p.internal || !EMAIL.test(email) || seen.has(k)) continue;
    seen.add(k);
    out.push({ name: p.name?.trim() || null, email });
  }
  return out;
}

/** A Do-this item's draft, or undefined when no one is left to email. */
export function emailDraft(key: PlaybookKey, people: Parameters<typeof draftRecipients>[0]): EmailDraft | undefined {
  const recipients = draftRecipients(people);
  return recipients.length ? { playbook: key, recipients } : undefined;
}

export const draftHref = (key: PlaybookKey) => `/admin/growth/email?playbook=${encodeURIComponent(key)}#write`;

/** Campaign key for a playbook send: one per playbook per day, so re-running it skips who already got it. */
export const draftCampaignKey = (key: PlaybookKey, now = new Date()) => `${key}-${now.toLocaleDateString("en-CA")}`;

/** Plain Message field values for a playbook: from Cole, no button, no P.S. */
export function draftValues(p: Playbook): Record<string, string> {
  return {
    from_address: "cole@xyra.dev",
    from_display_name: "Cole from xyra",
    message_body: p.body,
    cta_label: "",
    cta_link: "",
    signoff_closing: "",
    signoff_name: "cole",
    postscript: "",
  };
}
