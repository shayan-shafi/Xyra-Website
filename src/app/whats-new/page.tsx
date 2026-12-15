import type { Metadata } from "next";
import Link from "next/link";
import Footer from "@/components/Footer";
import StartButton from "@/components/StartButton";
import { publicChangelog, type PublicShip } from "@/lib/publicStats";
import { publishedDocs } from "@/lib/docs";
import { SIGN_IN_URL, SITE_OG_IMAGE, absoluteUrl, docsUrl } from "@/lib/site";

// xyra.dev/whats-new: everything we've shipped to the app, newest first.
// Same release notes as the admin Changelog, but only app releases (phone,
// web app, brain), only their "new" lines, and only what passes the public
// filter (src/lib/publicShips.ts: no promo codes, tracking, admin or people).
// Same-day repeats of one feature show once. Rebuilt at most once an hour.
// A release linked to a docs page (ship_events.docs_slug, set with
// `npm run docs -- link`) gets "more in the docs →", only while that page is
// published.

export const revalidate = 3600;

const DESCRIPTION = "Everything we've shipped to xyra, newest first: the web app, the iPhone app and the brain behind them.";

export const metadata: Metadata = {
  title: "What's new — xyra",
  description: DESCRIPTION,
  alternates: { canonical: absoluteUrl("/whats-new") },
  openGraph: { title: "What's new in xyra", description: DESCRIPTION, type: "website", siteName: "xyra", url: absoluteUrl("/whats-new"), images: [SITE_OG_IMAGE] },
  twitter: { card: "summary_large_image", title: "What's new in xyra", description: DESCRIPTION, images: [SITE_OG_IMAGE] },
};

const INK = "text-[#141414]";
const MUTED = "text-[#6b6a68]";
const TZ = "America/Chicago";

const SURFACE_LABEL: Record<PublicShip["surface"], string> = { web: "web app", phone: "iPhone", server: "brain" };

const monthKey = (iso: string) => new Date(iso).toLocaleDateString("en-US", { timeZone: TZ, month: "long", year: "numeric" });
const dayLabel = (iso: string) => new Date(iso).toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric" });

function byMonth(ships: PublicShip[]): [string, PublicShip[]][] {
  const out = new Map<string, PublicShip[]>();
  for (const s of ships) {
    const k = monthKey(s.shippedAt);
    out.set(k, [...(out.get(k) ?? []), s]);
  }
  return [...out.entries()];
}

function Nav() {
  return (
    <div className="mx-auto flex h-16 w-full max-w-[1400px] items-center justify-between px-6 sm:px-10">
      <Link href="/" className={`font-[family-name:var(--font-playfair)] text-[26px] font-medium tracking-tight ${INK}`}>
        xyra
      </Link>
      <div className="flex items-center gap-6 text-[15px]">
        <span className={INK} aria-current="page">
          what&apos;s new
        </span>
        <a href="/docs" className={`hidden sm:inline ${MUTED} transition-colors hover:text-[#141414]`}>
          docs
        </a>
        <Link href="/#pricing" className={`hidden sm:inline ${MUTED} transition-colors hover:text-[#141414]`}>
          pricing
        </Link>
        <a href={SIGN_IN_URL} className={`hidden sm:inline ${MUTED} transition-colors hover:text-[#141414]`}>
          sign in
        </a>
        <StartButton
          from="whats_new"
          location="whats_new_nav"
          className="text-[#141414] underline decoration-black/30 underline-offset-4 transition-all hover:decoration-black"
        />
      </div>
    </div>
  );
}

function Ship({ ship, docs }: { ship: PublicShip; docs: string | null }) {
  return (
    <li className="grid grid-cols-1 gap-1 py-6 sm:grid-cols-[120px_1fr] sm:gap-8">
      <div className={`text-[13px] ${MUTED}`}>
        <time dateTime={ship.shippedAt}>{dayLabel(ship.shippedAt)}</time>
        <span className="sm:block">
          <span className="sm:hidden"> · </span>
          {SURFACE_LABEL[ship.surface]}
        </span>
      </div>
      <div className="min-w-0">
        <h3 className={`text-[18px] font-medium leading-snug ${INK}`}>{ship.headline}</h3>
        {ship.items.length > 0 && (
          <ul className={`mt-2.5 space-y-1.5 text-[15px] leading-relaxed ${MUTED}`}>
            {ship.items.map((item) => (
              <li key={item} className="flex gap-2.5">
                <span aria-hidden className="mt-[0.7em] h-1 w-1 shrink-0 rounded-full bg-black/25" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        )}
        {docs && (
          <a
            href={docsUrl(`/${docs}`)}
            className={`mt-3 inline-block text-[14px] ${INK} underline decoration-black/25 underline-offset-4 transition-colors hover:decoration-black`}
          >
            more in the docs →
          </a>
        )}
      </div>
    </li>
  );
}

export default async function WhatsNewPage() {
  const log = await publicChangelog().catch((e) => {
    console.error("whats-new:", e);
    return null;
  });
  const ships = log?.ships ?? [];
  // Only link pages that are live, so an unpublished page never 404s from here.
  const liveDocs = new Set((await publishedDocs().catch(() => [])).map((p) => p.slug));
  const months = byMonth(ships);
  // The oldest entry shown, not the query's reach (release notes start mid-Nov 2026).
  const oldest = ships[ships.length - 1];
  const sinceMonth = oldest ? new Date(oldest.shippedAt).toLocaleDateString("en-US", { timeZone: TZ, month: "long", day: "numeric" }) : null;

  return (
    <div className="xyra-canvas min-h-screen">
      <Nav />
      <main className="mx-auto w-full max-w-3xl px-6 pb-24 pt-14 sm:px-10 sm:pt-20">
        <h1 className={`font-[family-name:var(--font-playfair)] text-[48px] font-medium leading-none tracking-tight sm:text-[64px] ${INK}`}>
          what&apos;s new
        </h1>
        <p className={`mt-5 max-w-xl text-[17px] leading-relaxed ${MUTED}`}>
          everything we&apos;ve shipped to xyra, newest first: the web app, the iPhone app and the brain behind them.
        </p>
        {ships.length > 0 && sinceMonth && (
          <p className="mt-8 flex items-baseline gap-2">
            <span className={`text-[44px] font-semibold leading-none tracking-tight ${INK}`}>{ships.length}</span>
            <span className={`text-[15px] ${MUTED}`}>updates since {sinceMonth}</span>
          </p>
        )}

        {months.length === 0 ? (
          <p className={`mt-16 text-[15px] ${MUTED}`}>nothing to show right now. check back soon.</p>
        ) : (
          months.map(([month, list]) => (
            <section key={month} className="mt-14">
              <h2 className={`border-b border-black/10 pb-3 text-[13px] font-semibold uppercase tracking-[0.06em] ${MUTED}`}>{month}</h2>
              <ul className="divide-y divide-black/[0.06]">
                {list.map((s) => (
                  <Ship key={`${s.shippedAt}-${s.headline}`} ship={s} docs={s.docs && liveDocs.has(s.docs) ? s.docs : null} />
                ))}
              </ul>
            </section>
          ))
        )}
      </main>
      <Footer />
    </div>
  );
}
