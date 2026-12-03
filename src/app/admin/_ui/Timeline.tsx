import type { ReactNode } from "react";
import { cx } from "./cx";

// A vertical list of milestones (a person's first days: signed up → tour →
// first action → AI → came back). Each step is done (filled dot), missed
// (warn ring) or pending (dashed: still to come); the state is also spoken.
// `children` renders under the list (a summary strip).

export type TimelineStep = {
  key: string;
  label: ReactNode;
  state: "done" | "missed" | "pending";
  value?: ReactNode;
  /** Muted, right-aligned: "+2h", "Dec 2, 3:14 PM". */
  when?: ReactNode;
};

const SPOKEN = { done: "Done:", missed: "Missed:", pending: "Not yet:" } as const;

export function Timeline({ steps, children }: { steps: TimelineStep[]; children?: ReactNode }) {
  return (
    <div>
      <ol className="relative">
        {steps.map((s, i) => (
          <li key={s.key} className="relative flex items-start gap-3 pb-3 last:pb-0">
            {i < steps.length - 1 && <span className="absolute left-[5px] top-4 h-full w-px bg-ui-line" aria-hidden="true" />}
            <span
              className={cx(
                "relative mt-1 h-[11px] w-[11px] shrink-0 rounded-full",
                s.state === "done" && "bg-ui-accent",
                s.state === "missed" && "border-2 border-ui-warn-mark bg-ui-surface",
                s.state === "pending" && "border border-dashed border-ui-line-strong bg-ui-surface",
              )}
              aria-hidden="true"
            />
            <span className="sr-only">{SPOKEN[s.state]}</span>
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 text-[13px]">
              <span className="text-ui-fg">{s.label}</span>
              <span className="flex items-baseline gap-2 text-right">
                {s.value}
                {s.when && <span className="ui-num text-[12px] text-ui-muted">{s.when}</span>}
              </span>
            </div>
          </li>
        ))}
      </ol>
      {children}
    </div>
  );
}
