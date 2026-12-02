"use client";

import { useRef, type KeyboardEvent } from "react";
import { cx } from "./cx";

// In-page toggle (e.g. Accounts / Waitlist, Week / Month). Radio-group
// semantics: arrow keys move the selection. For the page-level period use
// RangeControl (it writes the URL). Too wide for its box (phones), it scrolls
// sideways with the scrollbar hidden.

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  size = "sm",
}: {
  options: { value: T; label: string; count?: number }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  size?: "sm" | "md";
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  function onKey(e: KeyboardEvent, i: number) {
    const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = (i + d + options.length) % options.length;
    onChange(options[n].value);
    refs.current[n]?.focus();
  }
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-md bg-ui-sunken p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKey(e, i)}
            className={cx(
              "whitespace-nowrap rounded-[5px] font-medium transition-colors",
              size === "sm" ? "px-2 py-0.5 text-[12px] leading-5" : "px-2.5 py-1 text-[13px] leading-5",
              on ? "bg-ui-surface text-ui-fg shadow-[0_0_0_1px_rgb(var(--ui-line-strong))]" : "text-ui-fg-2 hover:text-ui-fg",
            )}
          >
            {o.label}
            {o.count != null && <span className="ui-num ml-1 text-ui-muted">{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
