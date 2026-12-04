// Finance categories + vendor rules (pure; no I/O). Used by the Brex sync, the
// admin Finance tab and its "recategorize" route.
//
// Every transaction gets a CATEGORY (what you see) and the category decides its
// KIND (what the math does):
//   cogs      costs that grow with users (infra, AI): cost per active user, gross margin
//   opex      everything else we spend: counts toward burn
//   transfer  money moving between our own accounts (paying the Brex card from
//             Brex cash, book transfers): NEVER burn, or card spend counts twice
//   income    money in (Stripe payouts, interest): not burn; revenue itself comes from Stripe

export type Kind = "cogs" | "opex" | "transfer" | "income";

export const CATEGORIES = [
  { name: "Infra", kind: "cogs", hint: "Supabase, Vercel, Resend, Expo, domains" },
  { name: "AI", kind: "cogs", hint: "OpenAI / Anthropic APIs, ElevenLabs" },
  { name: "Growth", kind: "opex", hint: "X ads, creators, video tools" },
  { name: "Tools", kind: "opex", hint: "Figma, Cursor, Claude / ChatGPT seats" },
  { name: "People", kind: "opex", hint: "contractors, payroll" },
  { name: "Admin & legal", kind: "opex", hint: "Carta, legal, Delaware, insurance" },
  { name: "Travel & meals", kind: "opex", hint: "" },
  { name: "Bank fees", kind: "opex", hint: "" },
  { name: "Other", kind: "opex", hint: "" },
  { name: "Uncategorized", kind: "opex", hint: "counts as burn until you sort it" },
  { name: "Transfer", kind: "transfer", hint: "card repayments, moves between our accounts" },
  { name: "Stripe payouts", kind: "income", hint: "" },
  { name: "Other income", kind: "income", hint: "interest, refunds to cash" },
] as const satisfies readonly { name: string; kind: Kind; hint: string }[];

export type Category = (typeof CATEGORIES)[number]["name"];
export const UNCATEGORIZED: Category = "Uncategorized";

const KIND_OF = new Map<string, Kind>(CATEGORIES.map((c) => [c.name, c.kind]));
export const kindOf = (category: string): Kind => KIND_OF.get(category) ?? "opex";
export const isCategory = (s: unknown): s is Category => typeof s === "string" && KIND_OF.has(s);

export type VendorRule = { pattern: string; vendor: string; category: Category };

/**
 * Built-in rules, first match wins (so the more specific line goes first:
 * "chatgpt" seats before the "openai" API). Patterns are lowercase substrings
 * of the merchant descriptor / description. Rules added in the admin
 * (finance_vendor_rules) are checked before these.
 */
export const DEFAULT_RULES: VendorRule[] = [
  // Tools that share a vendor with an API we resell
  { pattern: "chatgpt", vendor: "ChatGPT", category: "Tools" },
  { pattern: "claude.ai", vendor: "Claude", category: "Tools" },
  // AI (cogs)
  { pattern: "openai", vendor: "OpenAI", category: "AI" },
  { pattern: "anthropic", vendor: "Anthropic", category: "AI" },
  { pattern: "elevenlabs", vendor: "ElevenLabs", category: "AI" },
  { pattern: "replicate", vendor: "Replicate", category: "AI" },
  { pattern: "fal.ai", vendor: "fal", category: "AI" },
  { pattern: "deepgram", vendor: "Deepgram", category: "AI" },
  { pattern: "assemblyai", vendor: "AssemblyAI", category: "AI" },
  { pattern: "groq", vendor: "Groq", category: "AI" },
  // Infra (cogs)
  { pattern: "supabase", vendor: "Supabase", category: "Infra" },
  { pattern: "vercel", vendor: "Vercel", category: "Infra" },
  { pattern: "resend", vendor: "Resend", category: "Infra" },
  { pattern: "expo", vendor: "Expo", category: "Infra" },
  { pattern: "cloudflare", vendor: "Cloudflare", category: "Infra" },
  { pattern: "amazon web services", vendor: "AWS", category: "Infra" },
  { pattern: "aws", vendor: "AWS", category: "Infra" },
  { pattern: "google*cloud", vendor: "Google Cloud", category: "Infra" },
  { pattern: "google cloud", vendor: "Google Cloud", category: "Infra" },
  { pattern: "twilio", vendor: "Twilio", category: "Infra" },
  { pattern: "sentry", vendor: "Sentry", category: "Infra" },
  { pattern: "posthog", vendor: "PostHog", category: "Infra" },
  { pattern: "namecheap", vendor: "Namecheap", category: "Infra" },
  { pattern: "godaddy", vendor: "GoDaddy", category: "Infra" },
  // Growth
  { pattern: "twitter", vendor: "X Ads", category: "Growth" },
  { pattern: "x corp", vendor: "X Ads", category: "Growth" },
  { pattern: "facebk", vendor: "Meta Ads", category: "Growth" },
  { pattern: "meta platforms", vendor: "Meta Ads", category: "Growth" },
  { pattern: "google*ads", vendor: "Google Ads", category: "Growth" },
  { pattern: "google ads", vendor: "Google Ads", category: "Growth" },
  { pattern: "tiktok", vendor: "TikTok Ads", category: "Growth" },
  { pattern: "reddit", vendor: "Reddit Ads", category: "Growth" },
  { pattern: "higgsfield", vendor: "Higgsfield", category: "Growth" },
  { pattern: "capcut", vendor: "CapCut", category: "Growth" },
  // Tools
  { pattern: "figma", vendor: "Figma", category: "Tools" },
  { pattern: "cursor", vendor: "Cursor", category: "Tools" },
  { pattern: "anysphere", vendor: "Cursor", category: "Tools" },
  { pattern: "notion", vendor: "Notion", category: "Tools" },
  { pattern: "github", vendor: "GitHub", category: "Tools" },
  { pattern: "linear", vendor: "Linear", category: "Tools" },
  { pattern: "slack", vendor: "Slack", category: "Tools" },
  { pattern: "granola", vendor: "Granola", category: "Tools" },
  { pattern: "wispr", vendor: "Wispr Flow", category: "Tools" },
  { pattern: "1password", vendor: "1Password", category: "Tools" },
  { pattern: "canva", vendor: "Canva", category: "Tools" },
  { pattern: "adobe", vendor: "Adobe", category: "Tools" },
  { pattern: "loom", vendor: "Loom", category: "Tools" },
  { pattern: "zoom.us", vendor: "Zoom", category: "Tools" },
  { pattern: "calendly", vendor: "Calendly", category: "Tools" },
  { pattern: "framer", vendor: "Framer", category: "Tools" },
  { pattern: "gsuite", vendor: "Google Workspace", category: "Tools" },
  { pattern: "google workspace", vendor: "Google Workspace", category: "Tools" },
  { pattern: "apple developer", vendor: "Apple Developer", category: "Tools" },
  { pattern: "perplexity", vendor: "Perplexity", category: "Tools" },
  // People
  { pattern: "gusto", vendor: "Gusto", category: "People" },
  { pattern: "deel", vendor: "Deel", category: "People" },
  { pattern: "rippling", vendor: "Rippling", category: "People" },
  { pattern: "upwork", vendor: "Upwork", category: "People" },
  { pattern: "fiverr", vendor: "Fiverr", category: "People" },
  // Admin & legal
  { pattern: "carta", vendor: "Carta", category: "Admin & legal" },
  { pattern: "stripe atlas", vendor: "Stripe Atlas", category: "Admin & legal" },
  { pattern: "clerky", vendor: "Clerky", category: "Admin & legal" },
  { pattern: "delaware", vendor: "Delaware", category: "Admin & legal" },
  { pattern: "legalzoom", vendor: "LegalZoom", category: "Admin & legal" },
  { pattern: "vouch", vendor: "Vouch", category: "Admin & legal" },
  { pattern: "embroker", vendor: "Embroker", category: "Admin & legal" },
  // Travel & meals
  { pattern: "uber", vendor: "Uber", category: "Travel & meals" },
  { pattern: "lyft", vendor: "Lyft", category: "Travel & meals" },
  { pattern: "doordash", vendor: "DoorDash", category: "Travel & meals" },
  { pattern: "airbnb", vendor: "Airbnb", category: "Travel & meals" },
];

// Brex transaction types that settle the decision before any vendor rule.
const CARD_TRANSFER_TYPES = new Set(["COLLECTION"]); // the card balance being paid off
const CARD_NEGATIVE_TYPES = new Set(["REFUND", "CHARGEBACK", "REWARDS_CREDIT"]);
const CASH_TRANSFER_TYPES = new Set([
  "CARD_COLLECTION", // Brex cash paying the Brex card: the card spend is already counted
  "BOOK_TRANSFER",
  "INTRA_CUSTOMER_ACCOUNT_BOOK_TRANSFER",
  "FBO_TRANSFER",
  "BREX_OPERATIONAL_TRANSFER",
  "CRYPTO_BRIDGE",
  "STABLECOIN",
  "RECEIVABLES_OFFERS_ADVANCE",
  "RECEIVABLES_OFFERS_REPAYMENT",
  "RECEIVABLES_OFFERS_COLLECTION",
]);
const CASH_INCOME_TYPES = new Set(["INTEREST", "DIVIDEND", "REWARDS_REDEMPTION"]);
const CASH_FEE_TYPES = new Set(["FEE", "TRANSACTION_FEES_COLLECTION"]);

/**
 * Brex cash amounts: negative = money out of the account (bank-statement
 * convention). The spec doesn't say; the Finance tab warns if Stripe payouts
 * ever land as outflows, which would mean this is backwards.
 */
export const CASH_OUTFLOW_IS_NEGATIVE = true;

/** Positive = money out (spend). Card amounts are read by type, so their sign never matters. */
export function spendOf(source: "card" | "cash", type: string | null | undefined, amount: number): number {
  if (source === "card") {
    const t = type ?? "PURCHASE";
    if (CARD_NEGATIVE_TYPES.has(t)) return -Math.abs(amount);
    if (CARD_TRANSFER_TYPES.has(t)) return Math.abs(amount);
    return Math.abs(amount); // PURCHASE, BNPL_FEE
  }
  return CASH_OUTFLOW_IS_NEGATIVE ? -amount : amount;
}

const STRIP_PREFIX = /^(sq|tst|sp|py|pp|paypal|dd|gglpay|google|apple\.com\/bill)\s*\*\s*/i;

/** "OPENAI *CHATGPT SUBSCR" → "Openai"; "SQ *BLUE BOTTLE COFFEE SAN FRANCISCO CA" → "Blue Bottle Coffee". */
export function cleanVendor(raw: string): string {
  let s = (raw || "").trim();
  if (!s) return "Unknown";
  s = s.replace(STRIP_PREFIX, "");
  s = s.split(/[*#]/)[0];
  s = s.replace(/\b(www\.|\.com|\.io|\.ai|\.co|inc\.?|llc|ltd)\b/gi, " ");
  s = s.replace(/\d[\d\s-]{3,}/g, " ").replace(/\s+[A-Z]{2}$/, ""); // phone-ish digits, trailing state
  const words = s.split(/\s+/).filter((w) => w && !/^\d+$/.test(w)).slice(0, 3);
  if (!words.length) return raw.trim().slice(0, 40);
  return words.map((w) => (w.length <= 3 && w === w.toUpperCase() && /[A-Z]/.test(w) ? w : w[0].toUpperCase() + w.slice(1).toLowerCase())).join(" ");
}

/** Lowercase text a rule pattern is matched against. */
export function matchText(merchantRaw: string | null | undefined, description: string | null | undefined): string {
  return `${merchantRaw ?? ""} ${description ?? ""}`.toLowerCase();
}

/** Suggested rule pattern for a row: the cleaned vendor, lowercased. */
export function suggestPattern(vendor: string): string {
  return vendor.trim().toLowerCase().slice(0, 60);
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const matcherCache = new Map<string, RegExp>();

/** Whole-word-ish match: "aws" hits "AWS EMEA" but not "LAWSON", "canva" not "CANVAS". */
export function ruleMatches(text: string, pattern: string): boolean {
  if (!pattern) return false;
  let re = matcherCache.get(pattern);
  if (!re) {
    re = new RegExp(`(^|[^a-z0-9])${esc(pattern)}(?![a-z])`);
    matcherCache.set(pattern, re);
  }
  return re.test(text);
}

export type Classified = { vendor: string; category: Category; kind: Kind; ruled: boolean };

/**
 * Category for one transaction. Order: Brex type (transfers, interest, fees,
 * money in) → admin rules → built-in rules → Uncategorized.
 */
export function classify(
  t: { source: "card" | "cash"; brexType: string | null; spend: number; merchantRaw: string | null; description: string },
  rules: VendorRule[],
): Classified {
  const text = matchText(t.merchantRaw, t.description);
  const ruleHit = rules.find((r) => ruleMatches(text, r.pattern)) ?? DEFAULT_RULES.find((r) => ruleMatches(text, r.pattern));
  const vendor = ruleHit?.vendor ?? cleanVendor(t.merchantRaw || t.description);
  const by = (category: Category, ruled = true): Classified => ({ vendor, category, kind: kindOf(category), ruled });
  const type = t.brexType ?? "";

  if (t.source === "card" && CARD_TRANSFER_TYPES.has(type)) return { ...by("Transfer"), vendor: "Brex card repayment" };
  if (t.source === "cash") {
    if (CASH_TRANSFER_TYPES.has(type)) return { ...by("Transfer"), vendor: type === "CARD_COLLECTION" ? "Brex card repayment" : vendor };
    if (CASH_INCOME_TYPES.has(type)) return by("Other income");
    if (CASH_FEE_TYPES.has(type)) return { ...by("Bank fees"), vendor: "Brex" };
    if (t.spend < 0) return text.includes("stripe") ? { ...by("Stripe payouts"), vendor: "Stripe" } : by("Other income");
  }
  if (ruleHit) return by(ruleHit.category);
  return by(UNCATEGORIZED, false);
}
