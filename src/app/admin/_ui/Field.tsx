import { forwardRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { InfoTip } from "./Tooltip";
import { cx } from "./cx";

// Form controls. One look for every text box, select and textarea in the
// admin: 1px control border, 6px radius, the global accent focus ring (no
// per-field focus overrides). `size="sm"` is the 28px toolbar height (search
// boxes next to a Segmented); "md" is the form height.
//
//   <Field label="Group name" htmlFor="g" required missing={!name}>
//     <Input id="g" value={name} onChange={…} />
//   </Field>
//
// Help text goes in the Field's ⓘ, never in a line under the control.

const BASE =
  "rounded-md border border-ui-line-strong bg-ui-surface text-ui-fg placeholder:text-ui-muted disabled:opacity-50";
const SIZE = { sm: "h-7 px-2 text-[13px]", md: "px-2.5 py-1.5 text-[14px] leading-5" } as const;

export const inputCls = cx("w-full", BASE, SIZE.md);
export const selectCls = cx(BASE, "px-2 py-1 text-[13px] leading-5");

type Size = keyof typeof SIZE;

// cx doesn't merge Tailwind classes, so a caller's own width ("w-40") would
// lose to the default w-full; the default only applies when none is given.
const hasWidth = (c?: string) => !!c && /(^|\s)w-/.test(c);

export const Input = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, "size"> & { size?: Size }>(function Input(
  { size = "md", className, ...rest },
  ref,
) {
  return <input ref={ref} className={cx(!hasWidth(className) && "w-full", "min-w-0", BASE, SIZE[size], className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, Omit<SelectHTMLAttributes<HTMLSelectElement>, "size"> & { size?: Size }>(function Select(
  { size = "md", className, ...rest },
  ref,
) {
  return <select ref={ref} className={cx("min-w-0", BASE, size === "sm" ? SIZE.sm : "w-full px-2 py-1.5 text-[14px] leading-5", className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cx(!hasWidth(className) && "w-full", "resize-y", BASE, SIZE.md, className)} {...rest} />;
});

/** Label (+ optional ⓘ, required star and a right-aligned aside such as a character count) over one control. */
export function Field({
  label,
  info,
  required,
  missing,
  htmlFor,
  children,
  aside,
  className,
}: {
  label: ReactNode;
  info?: ReactNode;
  required?: boolean;
  /** Required and still empty: marks the star. */
  missing?: boolean;
  htmlFor?: string;
  children: ReactNode;
  aside?: ReactNode;
  className?: string;
}) {
  const star = required && (
    <>
      <span className={cx("ml-0.5", missing ? "text-ui-bad" : "text-ui-muted")} aria-hidden="true">
        *
      </span>
      <span className="sr-only"> (required{missing ? ", empty" : ""})</span>
    </>
  );
  const head = (Label: "label" | "span") => (
    <span className="mb-1 flex items-center gap-1.5">
      <Label {...(Label === "label" ? { htmlFor } : {})} className="text-[13px] font-medium text-ui-fg-2">
        {label}
        {star}
      </Label>
      {info && <InfoTip label={typeof label === "string" ? label : "About this field"}>{info}</InfoTip>}
      {aside && <span className="ui-num ml-auto text-[12px] font-normal text-ui-muted">{aside}</span>}
    </span>
  );
  // With an id, a <label for>. Without one (and no ⓘ button inside), the whole
  // field is the label, so the control still gets its name.
  if (!htmlFor && !info)
    return (
      <label className={cx("block min-w-0", className)}>
        {head("span")}
        {children}
      </label>
    );
  return (
    <div className={cx("min-w-0", className)}>
      {head("label")}
      {children}
    </div>
  );
}
