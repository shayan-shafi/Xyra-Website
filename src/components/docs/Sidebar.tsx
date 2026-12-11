"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { docHref } from "@/lib/docsModel";

// The docs sidebar: sections in reading order, the current page in ink.
// On a phone it folds into a "menu" button above the page.

type Group = { section: string; pages: { slug: string; title: string }[] };

export default function Sidebar({ groups, base }: { groups: Group[]; base: string }) {
  const pathname = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  const current = pathname.replace(/^\/docs(?=\/|$)/, "").replace(/^\/+/, "");

  const list = (
    <nav aria-label="docs" className="space-y-7 text-[14px]">
      <a href={docHref(base, "/")} className={`block ${current === "" ? "text-doc-ink font-medium" : "text-doc-muted hover:text-doc-ink"}`}>
        who are you?
      </a>
      {groups.map((g) => (
        <div key={g.section}>
          <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-doc-faint">{g.section}</p>
          <ul className="space-y-1.5">
            {g.pages.map((p) => {
              const on = current === p.slug;
              return (
                <li key={p.slug}>
                  <a
                    href={docHref(base, `/${p.slug}`)}
                    aria-current={on ? "page" : undefined}
                    className={`block leading-snug transition-colors ${on ? "font-medium text-doc-ink" : "text-doc-muted hover:text-doc-ink"}`}
                  >
                    {p.title}
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <>
      <div className="lg:hidden">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="mb-6 rounded-full border border-doc-ink/15 bg-doc-card/70 px-3.5 py-1.5 text-[13px] text-doc-ink"
        >
          {open ? "close menu" : "menu"}
        </button>
        {open && <div className="mb-10 rounded-2xl border border-doc-ink/10 bg-doc-card/80 p-5">{list}</div>}
      </div>
      <aside className="hidden lg:block lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:pb-10 lg:pr-4">{list}</aside>
    </>
  );
}
