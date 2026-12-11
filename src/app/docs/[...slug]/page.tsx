import type { Metadata } from "next";
import { notFound } from "next/navigation";
import DocMarkdown from "@/components/docs/DocMarkdown";
import CopyButton from "@/components/docs/CopyButton";
import PersonaBrain from "@/components/docs/PersonaBrain";
import Sidebar from "@/components/docs/Sidebar";
import { AgentMark, type AgentName } from "@/components/hero/stickers";
import { docsBase, publishedDoc, publishedDocs } from "@/lib/docs";
import {
  PERSONAS,
  docHref,
  headingsOf,
  isPersona,
  navTree,
  personaPages,
  prevNext,
} from "@/lib/docsModel";
import { DOCS_OG_IMAGE, docsUrl } from "@/lib/site";

// One docs page: title, summary, the markdown, "on this page", prev / next.
// A persona hub (kind 'persona', slug for/<persona>) also lists every use
// case and guide tagged with that persona, so a new use case shows up on its
// hubs as soon as it's published.

type Params = { params: { slug: string[] } };

const MARK: Record<string, AgentName> = {
  "connect/claude": "claude",
  "connect/chatgpt": "chatgpt",
  "connect/chatgpt-dots": "chatgpt",
  "connect/gemini": "gemini",
  "connect/perplexity": "perplexity",
  "connect/grok": "grok",
  "connect/muse": "muse",
  "connect/claude-code": "claude",
};

const INK = "text-doc-ink";
const MUTED = "text-doc-muted";

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const slug = params.slug.join("/");
  const page = await publishedDoc(slug);
  if (!page) return { title: "not found" };
  return {
    title: page.title,
    description: page.summary ?? undefined,
    alternates: { canonical: docsUrl(`/${slug}`) },
    openGraph: {
      title: `${page.title} · xyra docs`,
      description: page.summary ?? undefined,
      url: docsUrl(`/${slug}`),
      type: "article",
      siteName: "xyra docs",
      images: [DOCS_OG_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title: `${page.title} · xyra docs`,
      description: page.summary ?? undefined,
      images: [DOCS_OG_IMAGE],
    },
  };
}

export default async function DocPageView({ params }: Params) {
  const slug = params.slug.join("/");
  const [page, pages, base] = [
    await publishedDoc(slug),
    await publishedDocs(),
    docsBase(),
  ];
  if (!page) notFound();

  const toc = headingsOf(page.body_md);
  const { prev, next } = prevNext(pages, slug);
  const persona = page.kind === "persona" ? slug.replace(/^for\//, "") : null;
  const forYou =
    persona && isPersona(persona) ? personaPages(pages, persona) : [];
  const personaLabel = PERSONAS.find((p) => p.key === persona)?.label;
  const groups = navTree(pages).map((g) => ({
    section: g.section,
    pages: g.pages.map((p) => ({ slug: p.slug, title: p.title })),
  }));
  const mark = MARK[slug];
  const updated = new Date(page.updated_at).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  return (
    <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-x-14 px-6 pt-10 sm:px-10 lg:grid-cols-[220px_minmax(0,1fr)] lg:pt-14">
      <Sidebar groups={groups} base={base} />
      <div className="grid min-w-0 grid-cols-1 gap-x-12 pb-24 xl:grid-cols-[minmax(0,1fr)_200px]">
        <main className="min-w-0 max-w-3xl">
          <div
            className={
              persona && isPersona(persona)
                ? "grid items-center gap-6 md:grid-cols-[minmax(0,1fr)_380px]"
                : ""
            }
          >
            <div>
              <p className={`flex items-center gap-2 text-[13px] ${MUTED}`}>
                {page.section}
              </p>
              <h1
                className={`mt-2 flex items-center gap-4 text-[38px] font-semibold leading-[1.05] tracking-[-0.035em] sm:text-[48px] ${INK}`}
              >
                {mark && (
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] border border-doc-ink/[0.08] bg-doc-card">
                    <AgentMark name={mark} size={26} />
                  </span>
                )}
                {page.title}
              </h1>
              {page.summary && (
                <p
                  className={`mt-4 max-w-2xl text-[18px] leading-relaxed ${MUTED}`}
                >
                  {page.summary}
                </p>
              )}
            </div>
            {persona && isPersona(persona) && (
              <PersonaBrain
                persona={persona}
                className="hidden h-[320px] w-full md:block"
              />
            )}
          </div>

          <div className="mt-8">
            <DocMarkdown markdown={page.body_md} base={base} />
          </div>

          {forYou.length > 0 && (
            <section className="mt-14">
              <h2
                className={`border-b border-doc-ink/10 pb-3 text-[13px] font-semibold uppercase tracking-[0.06em] ${MUTED}`}
              >
                {personaLabel
                  ? `guides for you, ${personaLabel}`
                  : "guides for you"}
              </h2>
              <ul className="divide-y divide-doc-ink/[0.06]">
                {forYou.map((p) => (
                  <li key={p.slug}>
                    <a
                      href={docHref(base, `/${p.slug}`)}
                      className="block py-4"
                    >
                      <span className={`block text-[17px] font-medium ${INK}`}>
                        {p.title}
                      </span>
                      {p.summary && (
                        <span className={`mt-0.5 block text-[15px] ${MUTED}`}>
                          {p.summary}
                        </span>
                      )}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div
            className={`mt-14 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-doc-ink/10 pt-5 text-[12px] ${MUTED}`}
          >
            <span>updated {updated}</span>
            <CopyButton
              text={`# ${page.title}\n\n${page.summary ? `${page.summary}\n\n` : ""}${page.body_md}`}
              label="copy page as markdown"
            />
            <a
              href={base ? `/docs/md/${slug}` : `/${slug}.md`}
              className="hover:text-doc-ink"
            >
              view .md
            </a>
          </div>

          {(prev || next) && (
            <nav
              aria-label="next and previous"
              className="mt-8 grid grid-cols-2 gap-3"
            >
              {prev ? (
                <a
                  href={docHref(base, `/${prev.slug}`)}
                  className="rounded-xl border border-doc-ink/10 bg-doc-card/60 px-4 py-3 hover:border-doc-ink/30"
                >
                  <span className={`block text-[12px] ${MUTED}`}>
                    ← previous
                  </span>
                  <span className={`block text-[15px] ${INK}`}>
                    {prev.title}
                  </span>
                </a>
              ) : (
                <span />
              )}
              {next && (
                <a
                  href={docHref(base, `/${next.slug}`)}
                  className="rounded-xl border border-doc-ink/10 bg-doc-card/60 px-4 py-3 text-right hover:border-doc-ink/30"
                >
                  <span className={`block text-[12px] ${MUTED}`}>next →</span>
                  <span className={`block text-[15px] ${INK}`}>
                    {next.title}
                  </span>
                </a>
              )}
            </nav>
          )}
        </main>

        {toc.length > 1 && (
          <aside className="hidden xl:block">
            <div className="sticky top-24">
              <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-doc-faint">
                on this page
              </p>
              <ul className="space-y-1.5 text-[13px]">
                {toc.map((h) => (
                  <li key={h.id}>
                    <a
                      href={`#${h.id}`}
                      className={`${MUTED} hover:text-doc-ink`}
                    >
                      {h.text}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
