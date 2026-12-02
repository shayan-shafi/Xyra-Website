import type { ReactNode } from "react";

// "≈" before a value that was inferred, not recorded (e.g. derived from
// activity rows until the app's activation view is live). Spoken as "about".

export function Approx({
  on,
  children,
  title = "Inferred from activity, not recorded by the app",
}: {
  on: boolean;
  children: ReactNode;
  title?: string;
}) {
  if (!on) return <>{children}</>;
  return (
    <span title={title}>
      <span className="text-ui-muted" aria-hidden="true">
        ≈
      </span>
      <span className="sr-only">about </span>
      {children}
    </span>
  );
}
