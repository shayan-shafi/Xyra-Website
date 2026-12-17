"use client";

// ─── HeroBrainFile ───────────────────────────────────────────────────────────
// What opens when you tap a node: the app's own file panel (xyrav2
// BrainNodePanel) with the editing taken out. Breadcrumbs, the name in
// Playfair, the short page xyra writes from what's under it, then what's under
// it: shelves you can step into, and at the bottom the one-line memories the
// page was written from.
//
// It isn't a drawer here: it grows out of the node you tapped, floats beside it
// (above the thumb on a phone) at a slight angle, and goes back in on close.
// HeroBrain draws the beam between the two.

import { useEffect, useLayoutEffect, useRef } from "react";
import { FileText, X } from "lucide-react";
import { memoriesIn, pathTo, type SourceKey } from "./heroBrainData";
import { Mark } from "./HeroBrain";

const SERIF = "font-[family-name:var(--font-playfair)]";
const count = (n: number) => `${n} ${n === 1 ? "memory" : "memories"}`;
const NAMES: Record<SourceKey, string> = { chatgpt: "chatgpt", claude: "claude", gemini: "gemini", wispr: "wispr flow", health: "apple health" };

const Section = ({ children, n }: { children: string; n: number }) => (
  <p className="mb-1.5 mt-6 text-[12px] text-black/55 md:mt-9">{children}<span className="text-black/40"> · {n}</span></p>
);

export default function HeroBrainFile({ id, leaving, nodeAt, onOpen, onGone }: {
  id: string;
  /** Closing: it shrinks back into its node, then says it's gone. */
  leaving: boolean;
  /** Where its node is drawn right now, in the hero's own pixels. */
  nodeAt: (id: string) => { x: number; y: number } | null;
  onOpen: (id: string | null) => void;
  onGone: () => void;
}) {
  const body = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const gone = useRef(onGone);
  gone.current = onGone;
  useEffect(() => { body.current?.scrollTo(0, 0); }, [id]);
  useLayoutEffect(() => {
    const el = card.current;
    if (!el) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still) { if (leaving) gone.current(); return; }
    const at = nodeAt(id);
    if (at) el.style.transformOrigin = `${at.x - el.offsetLeft}px ${at.y - el.offsetTop}px`;
    const side = el.offsetLeft > 100; // beside the node, or under it on a phone
    const inNode = { opacity: 0, transform: `perspective(1400px) scale(0.04) ${side ? "rotateY(-55deg)" : "rotateX(50deg)"}` };
    const solid = { opacity: 1, offset: leaving ? 0.5 : 0.2 };
    const out = { opacity: 1, transform: "perspective(1400px) scale(1) rotateY(0deg) rotateX(0deg)" };
    const move = el.animate(leaving ? [out, solid, inNode] : [inNode, solid, out], {
      duration: leaving ? 420 : 950,
      easing: leaving ? "cubic-bezier(0.5, 0, 0.8, 0.3)" : "cubic-bezier(0.45, 0.35, 0.15, 1.04)",
      fill: leaving ? "forwards" : "none",
    });
    if (leaving) move.onfinish = () => gone.current();
    return () => move.cancel();
  }, [id, leaving, nodeAt]);
  const path = pathTo(id);
  const file = path[path.length - 1];
  if (!file) return null;
  const parts = id.split("/");
  const inside = file.inside ?? [], memories = file.memories ?? [];

  return (
    <aside
      ref={card}
      aria-label={file.label}
      className={`hero-brain-file absolute inset-x-2.5 bottom-2.5 z-[80] h-[59%] md:inset-x-auto md:bottom-7 md:right-8 md:top-[76px] md:h-auto md:w-[min(480px,42%)] ${leaving ? "pointer-events-none" : ""}`}
    >
      <div className="hero-brain-card flex h-full flex-col overflow-hidden rounded-[20px] border border-black/10 bg-white text-left text-black">
      <div className="flex items-center justify-between pl-5 pr-2 pt-1.5 md:pl-8 md:pr-5 md:pt-4">
        <nav className="flex min-w-0 items-center gap-1.5 text-[13px] text-black/55">
          <button type="button" onClick={() => onOpen(null)} className="py-2 hover:text-black">your brain</button>
          {path.slice(0, -1).map((f, i) => (
            <span key={f.label} className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="text-black/25">/</span>
              <button type="button" onClick={() => onOpen(parts.slice(0, i + 1).join("/"))} className="py-2 hover:text-black">{f.label.toLowerCase()}</button>
            </span>
          ))}
        </nav>
        <button type="button" onClick={() => onOpen(null)} aria-label="close" className="flex h-11 w-11 flex-none items-center justify-center rounded text-black/50 hover:text-black"><X size={17} /></button>
      </div>

      <div ref={body} data-lenis-prevent className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-8 md:px-8 md:pb-16">
        <div key={id} className="hero-brain-in">
          <h2 className={`${SERIF} text-[30px] leading-[1.1] tracking-[-0.02em] md:mt-3 md:text-[34px]`}>{file.label}</h2>
          <p className={`${SERIF} mt-3 text-[17px] leading-[27px] text-black/85 [text-wrap:pretty] md:mt-5 md:text-[18px] md:leading-[29px]`}>{file.sum}</p>

          {inside.length > 0 && (
            <>
              <Section n={inside.length}>{parts.length === 1 ? "shelves" : "pages"}</Section>
              {inside.map((f) => (
                <button key={f.label} type="button" onClick={() => onOpen(`${id}/${f.label}`)} className="group -mx-2 flex w-[calc(100%+1rem)] items-start gap-3 rounded-md px-2 py-3 text-left transition-colors hover:bg-black/[0.04]">
                  <FileText size={14} className="mt-[3px] flex-none text-black/35 group-hover:text-black" />
                  <span className={`${SERIF} min-w-0 flex-1 text-[16px] leading-tight`}>{f.label.toLowerCase()}</span>
                  <span className="flex-none pt-[3px] text-[12px] text-black/50">{count(memoriesIn(f).length)}</span>
                </button>
              ))}
            </>
          )}

          {memories.length > 0 && (
            <>
              <Section n={memories.length}>memories</Section>
              {memories.map(([text, from], i) => (
                <div key={text} className="hero-brain-line flex items-center gap-3 py-2.5" style={{ animationDelay: `${0.25 + i * 0.12}s` }}>
                  <p className={`${SERIF} min-w-0 flex-1 text-[16px] leading-[24px]`}>{text}</p>
                  <span className="flex-none" role="img" aria-label={`from ${NAMES[from]}`}><Mark k={from} size={15} /></span>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
      </div>
    </aside>
  );
}
