import { HrefLink } from "./HrefLink";
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cx } from "./cx";

// primary = the one thing on the page (ink). secondary = bordered. ghost =
// toolbar. danger = anything that sends, publishes or deletes for real, and
// those must also confirm (type-to-confirm for sends).

export type ButtonVariant = Variant;
type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

const V: Record<Variant, string> = {
  primary: "bg-ui-fg text-ui-surface hover:bg-ui-fg/85",
  secondary: "border border-ui-line-strong bg-ui-surface text-ui-fg hover:bg-ui-sunken",
  ghost: "text-ui-fg-2 hover:bg-ui-sunken hover:text-ui-fg",
  danger: "bg-ui-bad text-white hover:bg-ui-bad/90",
};
const S: Record<Size, string> = { sm: "h-7 px-2.5 text-[13px] gap-1.5", md: "h-8 px-3 text-[14px] gap-2" };

export function buttonClass(variant: Variant = "secondary", size: Size = "md", className?: string) {
  return cx(
    "inline-flex items-center justify-center whitespace-nowrap rounded-md font-medium transition-colors disabled:pointer-events-none disabled:opacity-45",
    V[variant],
    S[size],
    className,
  );
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size };

/** Forwards its ref, so popovers and confirms can return focus to it. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", className, ...rest },
  ref,
) {
  return <button ref={ref} type="button" className={buttonClass(variant, size, className)} {...rest} />;
});

export function ButtonLink({
  href,
  children,
  variant = "secondary",
  size = "md",
  className,
  external,
}: {
  href: string;
  children: ReactNode;
  variant?: Variant;
  size?: Size;
  className?: string;
  external?: boolean;
}) {
  if (external)
    return (
      <a href={href} target="_blank" rel="noreferrer" className={buttonClass(variant, size, className)}>
        {children}
      </a>
    );
  return (
    <HrefLink href={href} className={buttonClass(variant, size, className)}>
      {children}
    </HrefLink>
  );
}
