import type { Metadata } from "next";
import CopyButton from "@/components/docs/CopyButton";
import DitherBand from "@/components/docs/DitherBand";
import DocsHero from "@/components/docs/DocsHero";
import UseCaseGrid from "@/components/docs/UseCaseGrid";
import { AgentMark, type AgentName } from "@/components/hero/stickers";
import { docsBase, publishedDocs } from "@/lib/docs";
import { PERSONA_KEYS, docHref, personaPages, readingOrder } from "@/lib/docsModel";
import { DOCS_URL } from "@/lib/site";

// docs.xyra.dev's front page. A landing, not a doc: the hero (headline, the
// "who are you?" picker and the brain that answers it), five-minute start,
// every AI you can connect, use cases by who you are, the builder's corner,
// and how the brain works. Inner pages keep the sidebar ([...slug]).

export const metadata: Metadata = { title: { absolute: "xyra docs · your brain, in every ai" }, alternates: { canonical: DOCS_URL } };

const INK = "text-doc-ink";
const MUTED = "text-doc-muted";
const MCP_URL = "https://app.xyra.dev/api/mcp";
const PROMPT = "send everything you know about me to xyra";
const CLAUDE_CODE = `claude mcp add --scope user \\\n  --transport http xyra ${MCP_URL} \\\n  --header "Authorization: Bearer YOUR_TOKEN"`;

/** Which logo each connect guide gets (none = a letter tile). */
const MARK: Record<string, AgentName | undefined> = {
  "connect/claude": "claude",
  "connect/chatgpt": "chatgpt",
  "connect/chatgpt-dots": "chatgpt",
  "connect/gemini": "gemini",
  "connect/perplexity": "perplexity",
  "connect/grok": "grok",
  "connect/muse": "muse",
  "connect/claude-code": "claude",
};

function Eyebrow({ children }: { children: string }) {
  return <p className={`text-[13px] font-medium ${MUTED}`}>{children}</p>;
}

function H2({ children }: { children: string }) {
  return <h2 className={`mt-2 text-[32px] font-semibold leading-[1.05] tracking-[-0.03em] sm:text-[40px] ${INK}`}>{children}</h2>;
}

const MONO = { fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" };

export default async function DocsHome() {
  const [pages, base] = [await publishedDocs(), docsBase()];
  const counts = Object.fromEntries(PERSONA_KEYS.map((k) => [k, personaPages(pages, k).length]));
  const connect = readingOrder(pages.filter((p) => p.section === "connect your ai" && p.slug !== "connect/make-it-automatic"));
  const useCases = readingOrder(pages.filter((p) => p.kind === "use_case" && p.section !== "together"));
  const together = readingOrder(pages.filter((p) => p.kind === "use_case" && p.section === "together"));
  // shortcuts are reference, not a first read: keep them to the sidebar
  const brain = readingOrder(
    pages.filter((p) => ["using xyra", "your brain", "plans & limits", "privacy & control"].includes(p.section) && p.slug !== "keyboard-shortcuts"),
  ).slice(0, 9);
  const has = (slug: string) => pages.some((p) => p.slug === slug);

  return (
    <main>
      <DocsHero base={base} counts={counts} />
      <DitherBand />

      {/* five minutes */}
      <section className="mx-auto max-w-[1280px] px-6 py-20 sm:px-10">
        <Eyebrow>start here</Eyebrow>
        <H2>five minutes to an ai that knows you.</H2>
        <ol className="mt-10 grid grid-cols-1 gap-3 lg:grid-cols-3">
          <li className="rounded-2xl border border-doc-ink/[0.08] bg-doc-card/70 p-6">
            <span className={`text-[13px] ${MUTED}`}>1</span>
            <p className={`mt-2 text-[18px] font-semibold tracking-[-0.01em] ${INK}`}>sign up on a laptop</p>
            <p className={`mt-2 text-[15px] leading-relaxed ${MUTED}`}>start at xyra.dev. on a phone, xyra emails you the link to finish on your laptop.</p>
          </li>
          <li className="rounded-2xl border border-doc-ink/[0.08] bg-doc-card/70 p-6">
            <span className={`text-[13px] ${MUTED}`}>2</span>
            <p className={`mt-2 text-[18px] font-semibold tracking-[-0.01em] ${INK}`}>connect one ai</p>
            <p className={`mt-2 text-[15px] leading-relaxed ${MUTED}`}>
              settings → agents &amp; connectors. claude is one click; chatgpt adds xyra as a plugin. you choose read only, or read and write.
            </p>
          </li>
          <li className="rounded-2xl border border-doc-ink/[0.08] bg-doc-card/70 p-6">
            <span className={`text-[13px] ${MUTED}`}>3</span>
            <p className={`mt-2 text-[18px] font-semibold tracking-[-0.01em] ${INK}`}>ask it to send everything</p>
            <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-doc-ink/10 bg-doc-canvas px-3.5 py-2.5">
              <span className={`text-[14px] ${INK}`}>&ldquo;{PROMPT}&rdquo;</span>
              <CopyButton text={PROMPT} className="shrink-0" />
            </div>
            <p className={`mt-3 text-[15px] leading-relaxed ${MUTED}`}>it lands in about a minute, sorted into your folders.</p>
          </li>
        </ol>
        {has("quickstart") && (
          <a href={docHref(base, "/quickstart")} className={`mt-6 inline-block text-[15px] font-medium ${INK} underline decoration-doc-ink/25 underline-offset-4 hover:decoration-doc-ink`}>
            the full quickstart →
          </a>
        )}
      </section>

      {/* connect */}
      {connect.length > 0 && (
        <section className="border-t border-doc-ink/[0.07]">
          <div className="mx-auto max-w-[1280px] px-6 py-20 sm:px-10">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <Eyebrow>connect your ai</Eyebrow>
                <H2>one brain, every ai you use.</H2>
                <p className={`mt-4 max-w-2xl text-[16px] leading-relaxed ${MUTED}`}>
                  prefer your own model? connect it and it runs your brain the way xyra does: it remembers, logs to your boards, builds new ones
                  and keeps your shelves tidy.{" "}
                  {has("use-your-own-ai") && (
                    <a href={docHref(base, "/use-your-own-ai")} className={`${INK} underline decoration-doc-ink/25 underline-offset-4 hover:decoration-doc-ink`}>
                      what your ai can do →
                    </a>
                  )}
                </p>
              </div>
              {has("connect/make-it-automatic") && (
                <a href={docHref(base, "/connect/make-it-automatic")} className={`text-[15px] font-medium ${INK} underline decoration-doc-ink/25 underline-offset-4 hover:decoration-doc-ink`}>
                  then make it automatic →
                </a>
              )}
            </div>
            <div className="mt-10 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {connect.map((p) => {
                const mark = MARK[p.slug];
                const name = p.title.replace(/^connect\s+/i, "");
                return (
                  <a
                    key={p.slug}
                    href={docHref(base, `/${p.slug}`)}
                    className="group flex items-start gap-3 rounded-2xl border border-doc-ink/[0.08] bg-doc-card/70 p-4 transition-all hover:-translate-y-0.5 hover:border-doc-ink/25 hover:shadow-[0_10px_30px_rgba(0,0,0,0.06)]"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-doc-ink/[0.08] bg-doc-card">
                      {mark ? <AgentMark name={mark} size={18} /> : <span className={`text-[15px] font-semibold ${INK}`}>{name.charAt(0).toLowerCase()}</span>}
                    </span>
                    <span className="min-w-0">
                      <span className={`block text-[15px] font-semibold leading-tight ${INK}`}>{name}</span>
                      {p.summary && <span className={`mt-1 block text-[13px] leading-snug ${MUTED}`}>{p.summary}</span>}
                    </span>
                  </a>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* use cases */}
      {useCases.length > 0 && (
        <section className="border-t border-doc-ink/[0.07]">
          <div className="mx-auto max-w-[1280px] px-6 py-20 sm:px-10">
            <Eyebrow>use cases</Eyebrow>
            <H2>what people do with their brain.</H2>
            <p className={`mt-4 max-w-xl text-[16px] leading-relaxed ${MUTED}`}>worked examples, step by step. new ones land here as people find them.</p>
            <div className="mt-8">
              <UseCaseGrid items={useCases.map((p) => ({ slug: p.slug, title: p.title, summary: p.summary, personas: p.personas }))} base={base} />
            </div>
          </div>
        </section>
      )}

      {/* together */}
      {has("together") && (
        <section className="border-t border-doc-ink/[0.07]">
          <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-10 px-6 py-20 sm:px-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <div>
              <Eyebrow>xyra together</Eyebrow>
              <H2>one brain for your people.</H2>
              <p className={`mt-4 max-w-md text-[16px] leading-relaxed ${MUTED}`}>
                a shared node is a part of your brain you keep with friends, family or your team. everyone in it, and the ai each of them uses, can read it and add to
                it. the rest of your brain stays yours.
              </p>
              <ul className={`mt-6 space-y-2 text-[15px] ${INK}`}>
                {[
                  "up to 8 people, each with their own ai",
                  "memories and pages, word for word",
                  "see who changed what, undo anything",
                  "free up to 100 memories per node",
                ].map((t) => (
                  <li key={t} className="flex gap-3">
                    <span aria-hidden className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-doc-ink" />
                    {t}
                  </li>
                ))}
              </ul>
              <a
                href={docHref(base, "/together")}
                className={`mt-7 inline-block text-[15px] font-medium ${INK} underline decoration-doc-ink/25 underline-offset-4 hover:decoration-doc-ink`}
              >
                how shared nodes work →
              </a>
            </div>
            {together.length > 0 && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {together.map((p) => (
                  <a key={p.slug} href={docHref(base, `/${p.slug}`)} className="rounded-2xl border border-doc-ink/[0.08] bg-doc-card/70 p-5 transition-colors hover:border-doc-ink/25">
                    <span className={`block text-[16px] font-semibold tracking-[-0.01em] ${INK}`}>{p.title}</span>
                    {p.summary && <span className={`mt-1.5 block text-[14px] leading-relaxed ${MUTED}`}>{p.summary}</span>}
                  </a>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* builders */}
      <section className="border-t border-doc-ink/[0.07]">
        <div className="mx-auto grid max-w-[1280px] grid-cols-1 items-center gap-10 px-6 py-20 sm:px-10 lg:grid-cols-2">
          <div>
            <Eyebrow>for builders</Eyebrow>
            <H2>give your coding agent a memory.</H2>
            <p className={`mt-4 max-w-md text-[16px] leading-relaxed ${MUTED}`}>
              claude code, cursor, hermes and any mcp client read your brain with a personal token: your stack, your conventions, last week&apos;s decisions, in every session.
            </p>
            <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-[15px] font-medium">
              {has("connect/claude-code") && (
                <a href={docHref(base, "/connect/claude-code")} className={`${INK} underline decoration-doc-ink/25 underline-offset-4 hover:decoration-doc-ink`}>
                  claude code →
                </a>
              )}
              {has("connect/any-mcp-client") && (
                <a href={docHref(base, "/connect/any-mcp-client")} className={`${INK} underline decoration-doc-ink/25 underline-offset-4 hover:decoration-doc-ink`}>
                  cursor and any mcp client →
                </a>
              )}
              {has("reference/mcp") && (
                <a href={docHref(base, "/reference/mcp")} className={`${INK} underline decoration-doc-ink/25 underline-offset-4 hover:decoration-doc-ink`}>
                  all 18 tools →
                </a>
              )}
            </div>
          </div>
          <div className="overflow-hidden rounded-2xl border border-doc-ink/10 bg-[#1b1b1a] shadow-[0_20px_50px_rgba(0,0,0,0.12)]">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
              <span className="flex gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-doc-card/20" />
                <span className="h-2.5 w-2.5 rounded-full bg-doc-card/20" />
                <span className="h-2.5 w-2.5 rounded-full bg-doc-card/20" />
              </span>
              <span className="text-[12px] text-white/50">terminal</span>
              <CopyButton text={CLAUDE_CODE.replaceAll(" \\\n  ", " ")} className="!text-white/60 hover:!text-white" />
            </div>
            <pre className="overflow-x-auto px-5 py-5 text-[13px] leading-relaxed text-white/90" style={MONO}>
              {CLAUDE_CODE}
            </pre>
            <div className="border-t border-white/10 px-5 py-3 text-[12px] text-white/50">make the token in xyra: settings → agents &amp; connectors → connect an agent.</div>
          </div>
        </div>
      </section>

      {/* how it works */}
      {brain.length > 0 && (
        <section className="border-t border-doc-ink/[0.07]">
          <div className="mx-auto max-w-[1280px] px-6 py-20 sm:px-10">
            <Eyebrow>how it works</Eyebrow>
            <H2>xyra, boards and your brain.</H2>
            <div className="mt-10 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {brain.map((p) => (
                <a key={p.slug} href={docHref(base, `/${p.slug}`)} className="rounded-2xl border border-doc-ink/[0.08] bg-doc-card/70 p-5 transition-colors hover:border-doc-ink/25">
                  <span className={`block text-[16px] font-semibold tracking-[-0.01em] ${INK}`}>{p.title}</span>
                  {p.summary && <span className={`mt-1.5 block text-[14px] leading-relaxed ${MUTED}`}>{p.summary}</span>}
                </a>
              ))}
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
