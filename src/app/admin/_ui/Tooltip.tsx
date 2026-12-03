"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Info } from "lucide-react";
import { cx } from "./cx";

// Hover/focus/tap tooltip. This is where definitions and caveats live, so the
// page itself never needs an explanatory paragraph. Keyboard: focus shows it,
// Esc hides it. Touch: tap toggles. It flips to stay inside the viewport.

export function Tooltip({
  content,
  children,
  className,
}: {
  content: ReactNode;
  /** The trigger. Must be focusable content-wise; we wrap it in a span with tabIndex when needed. */
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(0);
  const [above, setAbove] = useState(false);
  const id = useId();
  const tip = useRef<HTMLSpanElement>(null);
  const wrap = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    if (!open || !tip.current) return;
    const r = tip.current.getBoundingClientRect();
    const pad = 12;
    let dx = 0;
    if (r.right > window.innerWidth - pad) dx = window.innerWidth - pad - r.right;
    if (r.left + dx < pad) dx = pad - r.left;
    setShift(dx);
    setAbove(r.bottom > window.innerHeight - pad);
  }, [open]);

  useEffect(() => {
    if (!open) {
      setShift(0);
      setAbove(false);
      return;
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    function onDown(e: PointerEvent) {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  return (
    <span
      ref={wrap}
      className={cx("relative inline-flex", className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      aria-describedby={open ? id : undefined}
    >
      {children}
      {open && (
        <span
          ref={tip}
          id={id}
          role="tooltip"
          className={cx(
            "pointer-events-none absolute left-1/2 z-50 w-max max-w-[min(280px,calc(100vw-24px))] rounded-md bg-ui-fg px-2.5 py-1.5 text-left text-[12px] font-normal leading-[17px] text-ui-canvas",
            above ? "bottom-full mb-1.5" : "top-full mt-1.5",
          )}
          style={{ transform: `translateX(calc(-50% + ${shift}px))` }}
        >
          {content}
        </span>
      )}
    </span>
  );
}

/** The ⓘ next to a label. One sentence of definition, never a paragraph. */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip content={children}>
      <button
        type="button"
        aria-label={`About ${label}`}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-ui-muted hover:text-ui-fg"
      >
        <Info size={13} strokeWidth={2} aria-hidden="true" />
      </button>
    </Tooltip>
  );
}
