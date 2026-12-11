"use client";

import { useState } from "react";
import { PERSONAS, docHref, type PersonaKey } from "@/lib/docsModel";

// The front page's use cases: cards you can filter by who you are.

type Card = { slug: string; title: string; summary: string | null; personas: string[] };

export default function UseCaseGrid({ items, base }: { items: Card[]; base: string }) {
  const [who, setWho] = useState<PersonaKey | "all">("all");
  const shown = who === "all" ? items : items.filter((c) => c.personas.includes(who));
  const chip = (on: boolean) =>
    `rounded-full border px-3.5 py-1.5 text-[13px] transition-colors ${on ? "border-doc-ink bg-doc-ink text-doc-paper" : "border-doc-ink/15 bg-doc-card/60 text-doc-body hover:border-doc-ink/40"}`;

  return (
    <div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="filter by who you are">
        <button type="button" className={chip(who === "all")} aria-pressed={who === "all"} onClick={() => setWho("all")}>
          all
        </button>
        {PERSONAS.map((p) => (
          <button key={p.key} type="button" className={chip(who === p.key)} aria-pressed={who === p.key} onClick={() => setWho(p.key)}>
            {p.label}
          </button>
        ))}
      </div>
      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((c) => (
          <a
            key={c.slug}
            href={docHref(base, `/${c.slug}`)}
            className="group flex flex-col rounded-2xl border border-doc-ink/[0.08] bg-doc-card/70 p-5 transition-all hover:-translate-y-0.5 hover:border-doc-ink/25 hover:shadow-[0_10px_30px_rgba(0,0,0,0.06)]"
          >
            <span className="text-[16px] font-semibold leading-snug tracking-[-0.01em] text-doc-ink">{c.title}</span>
            {c.summary && <span className="mt-1.5 text-[14px] leading-relaxed text-doc-muted">{c.summary}</span>}
            <span className="mt-auto pt-4 text-[12px] text-doc-faint">
              {c.personas
                .map((k) => PERSONAS.find((p) => p.key === k)?.label)
                .filter(Boolean)
                .join(" · ")}
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}
