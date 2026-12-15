import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import StartButton from "@/components/StartButton";
import Search from "@/components/docs/Search";
import { docsBase, publishedDocs } from "@/lib/docs";
import { docHref } from "@/lib/docsModel";
import { DOCS_OG_IMAGE, DOCS_URL, SIGN_IN_URL, SITE_URL } from "@/lib/site";

// docs.xyra.dev's frame: the site's canvas, a top bar (xyra docs · search ·
// what's new · sign in · start), the page, the footer. The front page runs
// full width; inner pages bring their own sidebar ([...slug]). Served on the docs
// host (src/middleware.ts rewrites it into /docs) and, for local work and
// previews, at /docs.

export const dynamic = "force-dynamic";

/** The browser chrome (phone address bar) matches the night canvas. */
export const viewport: Viewport = { themeColor: "#0e0e0d", colorScheme: "dark" };

export const metadata: Metadata = {
  metadataBase: new URL(DOCS_URL),
  title: { default: "xyra docs", template: "%s · xyra docs" },
  description: "How to use xyra: one memory for every AI you use. Guides by who you are, connect steps for every AI, and how your brain works.",
  // the docs' own card, not the site's (every page under here inherits it)
  openGraph: {
    title: "xyra docs",
    description: "Guides by who you are, connect steps for every AI, and how your brain works.",
    siteName: "xyra docs",
    type: "website",
    url: DOCS_URL,
    images: [DOCS_OG_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: "xyra docs",
    description: "Guides by who you are, connect steps for every AI, and how your brain works.",
    images: [DOCS_OG_IMAGE],
  },
};

const MUTED = "text-doc-muted";

export default async function DocsLayout({ children }: { children: ReactNode }) {
  const [pages, base] = [await publishedDocs(), docsBase()];

  return (
    <div className="xyra-canvas docs-night min-h-screen text-doc-ink font-[family-name:var(--font-schibsted)]">
      {/* Night past the page edges too: overscroll, the scrollbar, the browser chrome. */}
      <style>{`html, body { background: #0e0e0d; } ::-webkit-scrollbar-track { background: #0e0e0d; } ::-webkit-scrollbar-thumb { background: #3b3a38; }`}</style>
      <header className="sticky top-0 z-50 border-b border-doc-ink/[0.06] bg-doc-canvas/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center gap-4 px-6 sm:px-10">
          <a href={docHref(base, "/")} className="flex shrink-0 items-baseline gap-2">
            <span className="font-[family-name:var(--font-playfair)] text-[24px] font-medium tracking-tight text-doc-ink">xyra</span>
            <span className={`text-[14px] ${MUTED}`}>docs</span>
          </a>
          <div className="flex min-w-0 flex-1 justify-center">
            <Search items={pages.map((p) => ({ slug: p.slug, title: p.title, summary: p.summary, section: p.section }))} base={base} />
          </div>
          <div className="flex shrink-0 items-center gap-5 text-[14px]">
            <a href={`${SITE_URL}/whats-new`} className={`hidden lg:inline ${MUTED} hover:text-doc-ink`}>
              what&apos;s new
            </a>
            <a href={SIGN_IN_URL} className={`hidden md:inline ${MUTED} hover:text-doc-ink`}>
              sign in
            </a>
            <StartButton
              from="docs"
              location="docs_nav"
              className="hidden rounded-full bg-doc-ink px-4 py-1.5 text-[14px] font-medium text-doc-paper transition-opacity hover:opacity-85 sm:inline-block"
            />
          </div>
        </div>
      </header>

      {children}

      <footer className="border-t border-doc-ink/10 py-10">
        <div className={`mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4 px-6 text-[13px] sm:px-10 ${MUTED}`}>
          <a href={SITE_URL} className="font-[family-name:var(--font-playfair)] text-[18px] font-medium text-doc-ink">
            xyra
          </a>
          <div className="flex flex-wrap gap-5">
            <a href={SITE_URL} className="hover:text-doc-ink">xyra.dev</a>
            <a href={`${SITE_URL}/whats-new`} className="hover:text-doc-ink">what&apos;s new</a>
            <a href={`${SITE_URL}/privacy`} className="hover:text-doc-ink">privacy</a>
            <a href={`${SITE_URL}/terms`} className="hover:text-doc-ink">terms</a>
            <a href={docHref(base, "/llms.txt")} className="hover:text-doc-ink">llms.txt</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
