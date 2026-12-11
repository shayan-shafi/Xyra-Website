"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { PERSONAS, docHref, personaSlug, type PersonaKey } from "@/lib/docsModel";

// The docs front page's hero: "your brain, in every ai." on the left with
// the "who are you?" picker; the brain on the right. Hover or focus a persona
// and the brain turns to that person's folders and shows their shelves, so
// you see your brain before you read a word. Click opens the persona's hub.

const DocsBrain = dynamic(() => import("./DocsBrain"), { ssr: false });

const CAPTION: Record<PersonaKey, string> = {
  student: "a student's brain: classes, goals and sleep up front",
  working: "a brain at work: meetings, projects and decisions",
  building: "a builder's brain: the stack, decisions and conventions",
  everyone: "anyone's brain: who you are, your health, your goals",
};

const INK = "text-doc-ink";
const MUTED = "text-doc-muted";

export default function DocsHero({ base, counts }: { base: string; counts: Record<string, number> }) {
  const [persona, setPersona] = useState<PersonaKey | null>(null);

  return (
    <section className="relative mx-auto grid max-w-[1280px] grid-cols-1 items-center gap-x-10 px-6 pb-10 pt-12 sm:px-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:pb-16 lg:pt-16">
      <div className="relative z-10">
        <p className={`text-[13px] font-medium ${MUTED}`}>xyra docs</p>
        <h1 className={`mt-3 text-[44px] font-semibold leading-[1.0] tracking-[-0.04em] sm:text-[60px] ${INK}`} style={{ textWrap: "balance" }}>
          your brain, in every ai.
        </h1>
        <p className={`mt-5 max-w-[30rem] text-[17px] leading-relaxed ${MUTED}`}>
          tell xyra about yourself once. claude, chatgpt, gemini and the rest read the same memory, and add to it when you let them.
        </p>
        <div className="mt-7 flex flex-wrap items-center gap-3">
          <a href={docHref(base, "/quickstart")} className="rounded-full bg-doc-ink px-5 py-2.5 text-[15px] font-medium text-doc-paper transition-opacity hover:opacity-85">
            quickstart
          </a>
          <a href={docHref(base, "/connect/claude")} className={`rounded-full border border-doc-ink/15 bg-doc-card/70 px-5 py-2.5 text-[15px] font-medium ${INK} transition-colors hover:border-doc-ink/40`}>
            connect your ai
          </a>
        </div>

        <div className="mt-12">
          <p className={`text-[13px] font-medium ${MUTED}`}>who are you?</p>
          <ul className="mt-3 divide-y divide-doc-ink/[0.07] border-y border-doc-ink/[0.07]" onMouseLeave={() => setPersona(null)}>
            {PERSONAS.map((p) => {
              const on = persona === p.key;
              const n = counts[p.key] ?? 0;
              return (
                <li key={p.key}>
                  <a
                    href={docHref(base, `/${personaSlug(p.key)}`)}
                    onMouseEnter={() => setPersona(p.key)}
                    onFocus={() => setPersona(p.key)}
                    onBlur={() => setPersona(null)}
                    className="group flex items-center gap-4 py-3.5 outline-none"
                  >
                    <span className={`w-[92px] shrink-0 text-[18px] font-semibold tracking-[-0.01em] transition-colors ${on ? INK : "text-doc-ink/80"}`}>{p.label}</span>
                    <span className={`min-w-0 flex-1 text-[14px] leading-snug ${MUTED}`}>{p.line}</span>
                    <span className={`shrink-0 text-[13px] transition-all ${on ? `${INK} translate-x-0.5` : "text-doc-faint"}`}>
                      {n > 0 ? `${n} guides →` : "→"}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <div className="relative mt-10 h-[340px] sm:h-[440px] lg:mt-0 lg:h-[600px]">
        <DocsBrain persona={persona} className="h-full w-full" />
        <p className={`pointer-events-none absolute bottom-2 left-0 right-0 text-center text-[13px] transition-opacity duration-300 ${MUTED}`}>
          {persona ? CAPTION[persona] : "your brain has eight folders. hover who you are."}
        </p>
      </div>
    </section>
  );
}
