import type { Metadata } from "next";
import type { ReactNode } from "react";
import StartButton from "@/components/StartButton";
import Sidebar from "@/components/docs/Sidebar";
import Search from "@/components/docs/Search";
import { docsBase, publishedDocs } from "@/lib/docs";
import { docHref, navTree } from "@/lib/docsModel";
import { DOCS_URL, SIGN_IN_URL, SITE_URL } from "@/lib/site";

// docs.xyra.dev's frame: the site's canvas, a top bar (xyra docs · search ·
// what's new · sign in · start), the sidebar, the page. Served on the docs
// host (src/middleware.ts rewrites it into /docs) and, for local work and
// previews, at /docs.

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  metadataBase: new URL(DOCS_URL),
  title: { default: "xyra docs", template: "%s · xyra docs" },
  description: "How to use xyra: one memory for every AI you use. Guides by who you are, connect steps for every AI, and how your brain works.",
};

const MUTED = "text-[#6b6a68]";

export default async function DocsLayout({ children }: { children: ReactNode }) {
  const [pages, base] = [await publishedDocs(), docsBase()];
  const groups = navTree(pages).map((g) => ({ section: g.section, pages: g.pages.map((p) => ({ slug: p.slug, title: p.title })) }));

  return (
    <div className="xyra-canvas min-h-screen font-[family-name:var(--font-schibsted)]">
      <header className="sticky top-0 z-50 border-b border-black/[0.06] bg-[#fbfaf8]/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-4 px-6 sm:px-10">
          <a href={docHref(base, "/")} className="flex items-baseline gap-2">
            <span className="font-[family-name:var(--font-playfair)] text-[24px] font-medium tracking-tight text-[#141414]">xyra</span>
            <span className={`text-[14px] ${MUTED}`}>docs</span>
          </a>
          <div className="flex items-center gap-5 text-[14px]">
            <Search items={pages.map((p) => ({ slug: p.slug, title: p.title, summary: p.summary, section: p.section }))} base={base} />
            <a href={`${SITE_URL}/whats-new`} className={`hidden md:inline ${MUTED} hover:text-[#141414]`}>
              what&apos;s new
            </a>
            <a href={SIGN_IN_URL} className={`hidden md:inline ${MUTED} hover:text-[#141414]`}>
              sign in
            </a>
            <StartButton
              from="docs"
              location="docs_nav"
              className="hidden text-[#141414] underline decoration-black/30 underline-offset-4 transition-all hover:decoration-black sm:inline"
            />
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-x-14 px-6 pt-10 sm:px-10 lg:grid-cols-[220px_minmax(0,1fr)] lg:pt-14">
        <Sidebar groups={groups} base={base} />
        <div className="min-w-0 pb-24">{children}</div>
      </div>

      <footer className="border-t border-black/10 py-10">
        <div className={`mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4 px-6 text-[13px] sm:px-10 ${MUTED}`}>
          <a href={SITE_URL} className="font-[family-name:var(--font-playfair)] text-[18px] font-medium text-[#141414]">
            xyra
          </a>
          <div className="flex flex-wrap gap-5">
            <a href={SITE_URL} className="hover:text-[#141414]">xyra.dev</a>
            <a href={`${SITE_URL}/whats-new`} className="hover:text-[#141414]">what&apos;s new</a>
            <a href={`${SITE_URL}/privacy`} className="hover:text-[#141414]">privacy</a>
            <a href={`${SITE_URL}/terms`} className="hover:text-[#141414]">terms</a>
            <a href={docHref(base, "/llms.txt")} className="hover:text-[#141414]">llms.txt</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
