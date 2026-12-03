import type { ReactNode } from "react";
import { Check, ChevronRight } from "lucide-react";
import { InfoTip } from "./Tooltip";
import { cx } from "./cx";

// Card = a surface. Section = a titled card: title, optional ⓘ, an aside on
// the right (a count, a link, a Segmented control), the body, and an optional
// Details disclosure at the bottom for the long tail. No subtitles: if a
// section needs explaining, the explanation goes in `info`.

export function Card({ children, className, pad = true }: { children: ReactNode; className?: string; pad?: boolean }) {
  return <div className={cx("min-w-0 rounded-[10px] border border-ui-line bg-ui-surface", pad && "p-4 sm:p-5", className)}>{children}</div>;
}

export function Section({
  title,
  info,
  aside,
  children,
  details,
  detailsLabel = "Details",
  id,
  className,
  flush = false,
}: {
  title: string;
  info?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  /** Long tail: rendered collapsed under a "Details" disclosure. */
  details?: ReactNode;
  detailsLabel?: string;
  id?: string;
  className?: string;
  /** Body touches the card edges (tables). */
  flush?: boolean;
}) {
  return (
    <section id={id} className={cx("min-w-0 scroll-mt-16 rounded-[10px] border border-ui-line bg-ui-surface", className)} aria-label={title}>
      <header className="flex min-h-[44px] flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-3 sm:px-5">
        <h2 className="flex items-center gap-1.5 text-[14px] font-semibold text-ui-fg">
          {title}
          {info && <InfoTip label={title}>{info}</InfoTip>}
        </h2>
        {aside && <div className="ml-auto flex items-center gap-2 text-[13px] text-ui-muted">{aside}</div>}
      </header>
      <div className={cx(flush ? "pt-2" : "px-4 pb-4 pt-2 sm:px-5 sm:pb-5")}>{children}</div>
      {details && (
        <div className="border-t border-ui-line">
          <Details label={detailsLabel} bare>
            {details}
          </Details>
        </div>
      )}
    </section>
  );
}

/** Native <details>: keyboard + screen-reader accessible for free. */
export function Details({
  label = "Details",
  children,
  defaultOpen = false,
  bare = false,
  hint,
  id,
  className,
}: {
  label?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  /** No card chrome (used inside Section). */
  bare?: boolean;
  /** Muted text after the label, e.g. "12 more". */
  hint?: ReactNode;
  /** Anchor for Do-this links ("#unclaimed"). */
  id?: string;
  className?: string;
}) {
  return (
    <details id={id} open={defaultOpen} className={cx("group scroll-mt-16", !bare && "rounded-[10px] border border-ui-line bg-ui-surface", className)}>
      <summary className="flex cursor-pointer select-none items-center gap-1.5 rounded-[10px] px-4 py-2.5 text-[13px] font-medium text-ui-fg-2 hover:text-ui-fg sm:px-5">
        <ChevronRight size={15} className="transition-transform group-open:rotate-90" aria-hidden="true" />
        {label}
        {hint && <span className="font-normal text-ui-muted">{hint}</span>}
      </summary>
      <div className="px-4 pb-4 sm:px-5 sm:pb-5">{children}</div>
    </details>
  );
}

/** Two-up / three-up grid for sections. */
export function Grid({ children, cols = 2, className }: { children: ReactNode; cols?: 2 | 3; className?: string }) {
  return <div className={cx("grid gap-3", cols === 2 ? "lg:grid-cols-2" : "lg:grid-cols-3", className)}>{children}</div>;
}

/** Vertical rhythm between page bands. */
export function Stack({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("flex flex-col gap-3", className)}>{children}</div>;
}

/**
 * One numbered step of a tool flow (Email Ops: Who · Write · Check · Send): a
 * Section whose title carries the step number, ticked when done.
 */
export function Step({
  id,
  n,
  title,
  done,
  info,
  aside,
  children,
  className,
}: {
  id: string;
  n: number;
  title: string;
  done?: boolean;
  info?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const hid = `${id}-title`;
  return (
    <section id={id} aria-labelledby={hid} className={cx("min-w-0 scroll-mt-16 rounded-[10px] border border-ui-line bg-ui-surface", className)}>
      <header className="flex min-h-[44px] flex-wrap items-center gap-x-2.5 gap-y-1 px-4 pt-3 sm:px-5">
        <span
          className={cx(
            "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold",
            done ? "bg-ui-good-bg text-ui-good" : "bg-ui-sunken text-ui-fg-2",
          )}
          aria-hidden="true"
        >
          {done ? <Check size={13} strokeWidth={2.5} /> : n}
        </span>
        <h2 id={hid} className="flex items-center gap-1.5 text-[14px] font-semibold text-ui-fg">
          <span className="sr-only">Step {n}: </span>
          {title}
          {done && <span className="sr-only"> (done)</span>}
          {info && <InfoTip label={title}>{info}</InfoTip>}
        </h2>
        {aside && <div className="ml-auto flex items-center gap-2 text-[13px] text-ui-muted">{aside}</div>}
      </header>
      <div className="px-4 pb-4 pt-2 sm:px-5 sm:pb-5">{children}</div>
    </section>
  );
}
