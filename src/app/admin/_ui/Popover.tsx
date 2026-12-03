"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button, type ButtonVariant } from "./Button";
import { cx } from "./cx";

// A button that opens a small panel under it (extra filters, a custom date
// range). Outside click or Esc closes it; Esc puts focus back on the button.
// Not a modal: for anything bigger use Drawer.
//
//   <Popover label="More filters" button={<><SlidersHorizontal size={14} /> More filters</>}>
//     …controls…
//   </Popover>

export function Popover({
  open: openProp,
  onOpenChange,
  button,
  label,
  children,
  variant = "ghost",
  align = "end",
  width = 340,
  className,
  buttonClassName,
}: {
  /** Controlled open state (optional). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** What the opener shows. */
  button: ReactNode;
  /** Accessible name of the panel. */
  label: string;
  children: ReactNode;
  variant?: ButtonVariant;
  /** Which edge of the button the panel lines up with (from sm up; phones always start). */
  align?: "start" | "end";
  width?: number;
  className?: string;
  /** Replace the Button look entirely (e.g. a segment inside RangeControl). */
  buttonClassName?: string;
}) {
  const [own, setOwn] = useState(false);
  const open = openProp ?? own;
  const changeRef = useRef(onOpenChange);
  changeRef.current = onOpenChange;
  const setOpen = useCallback((next: boolean) => {
    setOwn(next);
    changeRef.current?.(next);
  }, []);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        btn.current?.focus();
      }
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, setOpen]);

  return (
    <div className={cx("relative", className)} ref={box}>
      {buttonClassName ? (
        <button ref={btn} type="button" className={buttonClassName} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {button}
        </button>
      ) : (
        <Button ref={btn} variant={variant} size="sm" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {button}
        </Button>
      )}
      {open && (
        <div
          id={id}
          role="group"
          aria-label={label}
          className={cx(
            "absolute left-0 top-full z-40 mt-1.5 rounded-lg border border-ui-line bg-ui-surface p-3",
            align === "end" && "sm:left-auto sm:right-0",
          )}
          style={{ width: `min(${width}px, calc(100vw - 32px))`, boxShadow: "var(--ui-shadow-pop)" }}
        >
          {children}
        </div>
      )}
    </div>
  );
}
