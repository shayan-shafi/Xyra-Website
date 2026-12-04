import type { ReactNode } from "react";
import { Card, Details } from "./Card";
import { cx } from "./cx";

// Empty is information, not an apology: one line saying what's true, one line
// (optional) saying what would change it, and at most one action.

export function EmptyState({
  title,
  hint,
  action,
  icon,
  compact = false,
}: {
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={cx("flex flex-col items-center justify-center text-center", compact ? "py-6" : "py-12")}>
      {icon && <div className="mb-2 text-ui-muted">{icon}</div>}
      <p className="text-[14px] font-medium text-ui-fg-2">{title}</p>
      {hint && <p className="mt-0.5 max-w-[42ch] text-[13px] text-ui-muted">{hint}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

const SOURCES = {
  site: { title: "Site database isn't connected", hint: "Set SUPABASE_SERVICE_ROLE_KEY for this environment, then reload." },
  app: { title: "App database isn't connected", hint: "Set APP_SUPABASE_SERVICE_ROLE_KEY for this environment, then reload." },
  stripe: { title: "Stripe isn't connected", hint: "Set a read-only STRIPE_ADMIN_KEY for this environment, then reload." },
  brex: { title: "Brex isn't connected", hint: "Set a read-only BREX_API_TOKEN for this environment, then reload." },
} as const;

/**
 * The one "this tab can't read its data" state: which source is missing, the
 * env var that fixes it, and the longer steps behind "How to fix".
 */
export function NotConnected({ source, children }: { source: keyof typeof SOURCES; children?: ReactNode }) {
  const s = SOURCES[source];
  return (
    <Card>
      <EmptyState title={s.title} hint={s.hint} />
      {children && (
        <Details label="How to fix" bare>
          <div className="text-[13px] text-ui-fg-2">{children}</div>
        </Details>
      )}
    </Card>
  );
}

/** A read that threw: what failed, and the error text. */
export function LoadError({ what, error }: { what: string; error: string }) {
  return (
    <Card>
      <EmptyState title={`Couldn't load ${what}`} hint={<code className="font-mono text-[12px]">{error}</code>} />
    </Card>
  );
}
