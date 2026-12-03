import { HrefLink } from "./HrefLink";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cx } from "./cx";
import { DraftEmailButton } from "./DraftEmailButton";
import type { EmailDraft } from "./emailDraft";

// "Do this": the ≤ 3 things worth doing today, each one line, each carrying
// the number that triggered it. Rules live in the tab (see SPEC.md §5 per
// tab); this only renders. Nothing to do is a real state and says so.
//
//   const items = doThis(
//     mrrDown && { id: "churn", tone: "bad", text: "Email the 2 people who canceled", metric: "−$24 MRR", href: "#subs" },
//     …
//   );

export type Action = {
  id: string;
  /** bad = losing something now · warn = will cost you soon · good = a win to double down on · info = housekeeping */
  tone: "bad" | "warn" | "good" | "info";
  /** One imperative line. "Email Sam: card failed twice". No trailing period. */
  text: ReactNode;
  /** The triggering number, short: "2 failed", "−$24", "0 in 5d". */
  metric?: string;
  href?: string;
  /** Lower sorts first. Default by tone: bad 0, warn 1, good 2, info 3. */
  priority?: number;
  /**
   * For items about people: who they are and which email playbook fits.
   * Adds a "Draft email" link under the line that opens Email Ops with them
   * as recipients and the playbook's draft filled in (never sends). Build it
   * with emailDraft() so team, test and hidden people are left out.
   */
  draft?: EmailDraft;
};

const TONE_ORDER = { bad: 0, warn: 1, good: 2, info: 3 } as const;
const DOT: Record<Action["tone"], string> = {
  bad: "bg-ui-bad",
  warn: "bg-ui-warn-mark",
  good: "bg-ui-good",
  info: "bg-ui-muted",
};
// One item spans the band; two or three share it evenly.
const COLS: Record<number, string> = { 1: "", 2: "lg:grid-cols-2", 3: "lg:grid-cols-3" };
const TONE_WORD: Record<Action["tone"], string> = { bad: "Urgent", warn: "Soon", good: "Opportunity", info: "Note" };

/** Filter falsy rules, sort by priority, keep the top 3. */
export function doThis(...rules: Array<Action | false | null | undefined>): Action[] {
  return rules
    .filter((r): r is Action => !!r)
    .sort((a, b) => (a.priority ?? TONE_ORDER[a.tone]) - (b.priority ?? TONE_ORDER[b.tone]))
    .slice(0, 3);
}

export function ActionList({
  items,
  title = "Do this",
  empty = "Nothing needs you right now",
}: {
  items: Action[];
  title?: string;
  empty?: string;
}) {
  const shown = items.slice(0, 3);
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-x-5 rounded-[10px] border border-ui-line bg-ui-surface px-4 py-2 lg:flex-row lg:items-start lg:py-1.5"
    >
      <h2 className="shrink-0 pt-1.5 text-[13px] font-medium text-ui-fg-2 lg:w-16 lg:pt-[9px]">{title}</h2>
      {shown.length === 0 ? (
        <p className="flex items-center gap-2 py-2 text-[14px] text-ui-fg-2 lg:pt-2">
          <span className="h-2 w-2 rounded-full bg-ui-good" aria-hidden="true" />
          {empty}
        </p>
      ) : (
        <ul className={cx("grid min-w-0 flex-1 lg:gap-x-5", COLS[shown.length])}>
          {shown.map((a) => {
            const inner = (
              <>
                <span className={cx("mt-[7px] h-2 w-2 shrink-0 rounded-full", DOT[a.tone])} aria-hidden="true" />
                <span className="sr-only">{TONE_WORD[a.tone]}: </span>
                <span className="min-w-0 flex-1 text-[14px] leading-5 text-ui-fg">{a.text}</span>
                {a.metric && (
                  <span className="ui-num shrink-0 rounded bg-ui-sunken px-1.5 text-[12px] font-medium leading-5 text-ui-fg-2">{a.metric}</span>
                )}
                {a.href && <ChevronRight size={15} className="mt-0.5 shrink-0 text-ui-muted" aria-hidden="true" />}
              </>
            );
            return (
              <li key={a.id} className={cx("min-w-0 border-t border-ui-line first:border-t-0 lg:border-t-0", a.draft && "pb-1.5")}>
                {a.href ? (
                  <HrefLink href={a.href} className="-mx-1.5 flex items-start gap-2.5 rounded-md px-1.5 py-2 hover:bg-ui-sunken">
                    {inner}
                  </HrefLink>
                ) : (
                  <div className="flex items-start gap-2.5 py-2">{inner}</div>
                )}
                {a.draft && a.draft.recipients.length > 0 && <DraftEmailButton draft={a.draft} className="-mt-1 ml-[18px]" />}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
