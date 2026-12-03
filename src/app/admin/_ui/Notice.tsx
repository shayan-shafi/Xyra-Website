import type { ReactNode } from "react";
import { AlertTriangle, Info, XOctagon } from "lucide-react";
import { cx } from "./cx";

// One-line banner for data problems ("Stripe key is missing a permission").
// Longer explanation goes in `more` (collapsed). Icon + tone, never colour alone.

const STYLE = {
  info: { cls: "border-ui-line bg-ui-surface text-ui-fg-2", Icon: Info },
  warn: { cls: "border-ui-warn/30 bg-ui-warn-bg text-ui-warn", Icon: AlertTriangle },
  bad: { cls: "border-ui-bad/30 bg-ui-bad-bg text-ui-bad", Icon: XOctagon },
} as const;

export function Notice({ tone = "info", children, more }: { tone?: keyof typeof STYLE; children: ReactNode; more?: ReactNode }) {
  const { cls, Icon } = STYLE[tone];
  return (
    <div className={cx("mb-3 rounded-[10px] border px-3.5 py-2.5 text-[13px]", cls)} role={tone === "info" ? "status" : "alert"}>
      <div className="flex items-start gap-2">
        <Icon size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          {children}
          {more && (
            <details className="mt-1">
              <summary className="cursor-pointer text-[12px] underline underline-offset-2">More</summary>
              <div className="mt-1 text-[12px] opacity-90">{more}</div>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}
