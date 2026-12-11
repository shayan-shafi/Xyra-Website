import type { ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { docHref, headingId } from "@/lib/docsModel";
import CopyButton from "./CopyButton";

// Markdown for docs.xyra.dev pages (and the admin Docs preview). The site's
// look: Schibsted prose in grey, ink headings with anchor ids, code in white
// cards with a copy button, tables in rounded cards. Two extras:
//   - callouts: a quote that starts with **note**, **tip** or **heads up**
//   - links between docs pages are written "/connect/claude"; `base` makes them
//     work on docs.xyra.dev ("") and under /docs anywhere else ("/docs").

const INK = "text-doc-ink";
// The site maps its "mono" font to Schibsted; commands need a real monospace.
const MONO = { fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" };
const MUTED = "text-doc-body";

export function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (node && typeof node === "object" && "props" in node) return textOf((node as { props: { children?: ReactNode } }).props.children);
  return "";
}

const CALLOUT: Record<string, string> = {
  note: "border-doc-ink/15 bg-doc-card/70",
  tip: "border-[#2a78d6]/30 bg-[#2a78d6]/[0.05]",
  "heads up": "border-[#c2410c]/30 bg-[#c2410c]/[0.05]",
};

export default function DocMarkdown({ markdown, base = "" }: { markdown: string; base?: string }) {
  return (
    <div className={`text-[16px] leading-[1.7] ${MUTED}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h2: ({ children }) => (
            <h2 id={headingId(textOf(children))} className={`scroll-mt-24 mt-12 mb-3 text-[24px] font-semibold leading-tight tracking-tight ${INK}`}>
              {children}
            </h2>
          ),
          h3: ({ children }) => <h3 className={`mt-8 mb-2 text-[18px] font-semibold ${INK}`}>{children}</h3>,
          p: ({ children }) => <p className="my-4">{children}</p>,
          a: ({ href, children }) => {
            const to = docHref(base, href ?? "");
            const external = /^https?:\/\//.test(to);
            return (
              <a
                href={to}
                className={`${INK} underline decoration-doc-ink/25 underline-offset-4 transition-colors hover:decoration-doc-ink`}
                {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              >
                {children}
              </a>
            );
          },
          ul: ({ children }) => <ul className="my-4 list-disc space-y-1.5 pl-5 marker:text-doc-ink/30">{children}</ul>,
          ol: ({ children }) => <ol className="my-4 list-decimal space-y-1.5 pl-5 marker:text-doc-ink/40">{children}</ol>,
          li: ({ children }) => <li className="pl-1">{children}</li>,
          strong: ({ children }) => <strong className={`font-semibold ${INK}`}>{children}</strong>,
          hr: () => <hr className="my-10 border-doc-ink/10" />,
          img: ({ src, alt }) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={typeof src === "string" ? src : ""} alt={alt ?? ""} className="my-6 w-full rounded-xl border border-doc-ink/10" loading="lazy" />
          ),
          blockquote: ({ children }) => {
            const first = textOf(children).trim().toLowerCase();
            const kind = Object.keys(CALLOUT).find((k) => first.startsWith(k));
            return (
              <div className={`my-6 rounded-xl border px-4 py-1 ${kind ? CALLOUT[kind] : "border-doc-ink/10 bg-doc-card/50"}`} role={kind ? "note" : undefined}>
                {children}
              </div>
            );
          },
          pre: ({ children }) => {
            const code = textOf(children).replace(/\n$/, "");
            return (
              <div className="group relative my-5">
                <pre className="overflow-x-auto rounded-xl pt-9 [&_code]:border-0 [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-[13px] border border-doc-ink/10 bg-doc-card px-4 py-3.5 text-[13px] leading-relaxed text-doc-ink shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
                  {children}
                </pre>
                <CopyButton text={code} className="absolute right-3 top-2 rounded-md px-1.5" />
              </div>
            );
          },
          code: ({ className, children }) =>
            className ? (
              <code style={MONO}>{children}</code>
            ) : (
              <code style={MONO} className="rounded-md border border-doc-ink/10 bg-doc-card px-1.5 py-0.5 text-[0.85em] text-doc-ink">
                {children}
              </code>
            ),
          table: ({ children }) => (
            <div className="my-6 overflow-x-auto rounded-xl border border-doc-ink/10 bg-doc-card">
              <table className="w-full border-collapse text-[15px]">{children}</table>
            </div>
          ),
          th: ({ children }) => <th className={`border-b border-doc-ink/10 px-4 py-2.5 text-left text-[13px] font-semibold ${INK}`}>{children}</th>,
          td: ({ children }) => <td className="border-t border-doc-ink/5 px-4 py-2.5 align-top">{children}</td>,
        }}
      >
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
