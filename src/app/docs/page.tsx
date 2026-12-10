import type { Metadata } from "next";
import { docsBase, publishedDocs } from "@/lib/docs";
import { PERSONAS, docHref, personaPages, personaSlug, readingOrder } from "@/lib/docsModel";
import { DOCS_URL } from "@/lib/site";

// docs.xyra.dev's front page: "who are you?". Four cards, each to its hub
// (for/<persona>); then where to start, and the newest use cases.

export const metadata: Metadata = { title: { absolute: "xyra docs · who are you?" }, alternates: { canonical: DOCS_URL } };

const INK = "text-[#141414]";
const MUTED = "text-[#6b6a68]";

export default async function DocsHome() {
  const [pages, base] = [await publishedDocs(), docsBase()];
  const start = readingOrder(pages.filter((p) => p.section === "get started")).slice(0, 3);
  const useCases = [...pages.filter((p) => p.kind === "use_case")].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 6);

  return (
    <main className="max-w-3xl">
      <h1 className={`font-[family-name:var(--font-playfair)] text-[48px] font-medium leading-none tracking-tight sm:text-[64px] ${INK}`}>who are you?</h1>
      <p className={`mt-5 max-w-xl text-[17px] leading-relaxed ${MUTED}`}>
        xyra is one memory for every AI you use. pick what sounds like you, and we&apos;ll show you what xyra looks like for your life, step by step.
      </p>

      <div className="mt-10 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {PERSONAS.map((p) => {
          const n = personaPages(pages, p.key).length;
          return (
            <a
              key={p.key}
              href={docHref(base, `/${personaSlug(p.key)}`)}
              className="group rounded-2xl border border-black/10 bg-white/70 p-5 transition-colors hover:border-black/30"
            >
              <span className={`block text-[20px] font-semibold ${INK}`}>{p.label}</span>
              <span className={`mt-1.5 block text-[15px] leading-snug ${MUTED}`}>{p.line}</span>
              <span className={`mt-4 block text-[13px] ${MUTED} group-hover:text-[#141414]`}>
                {n > 0 ? `${n} ${n === 1 ? "guide" : "guides"} →` : "see how →"}
              </span>
            </a>
          );
        })}
      </div>

      {start.length > 0 && (
        <section className="mt-16">
          <h2 className={`border-b border-black/10 pb-3 text-[13px] font-semibold uppercase tracking-[0.06em] ${MUTED}`}>start here</h2>
          <ul className="divide-y divide-black/[0.06]">
            {start.map((p) => (
              <li key={p.slug}>
                <a href={docHref(base, `/${p.slug}`)} className="block py-4">
                  <span className={`block text-[17px] font-medium ${INK}`}>{p.title}</span>
                  {p.summary && <span className={`mt-0.5 block text-[15px] ${MUTED}`}>{p.summary}</span>}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {useCases.length > 0 && (
        <section className="mt-14">
          <h2 className={`border-b border-black/10 pb-3 text-[13px] font-semibold uppercase tracking-[0.06em] ${MUTED}`}>newest use cases</h2>
          <ul className="divide-y divide-black/[0.06]">
            {useCases.map((p) => (
              <li key={p.slug}>
                <a href={docHref(base, `/${p.slug}`)} className="block py-4">
                  <span className={`block text-[17px] font-medium ${INK}`}>{p.title}</span>
                  {p.summary && <span className={`mt-0.5 block text-[15px] ${MUTED}`}>{p.summary}</span>}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
