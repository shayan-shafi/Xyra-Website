"use client";

import { useState } from "react";
import { Check, Link2 } from "lucide-react";

/** Small "copy sign-up link" icon button for a code row; doesn't open the row's drawer. */
export default function CopyLink({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      title={copied ? "Copied" : `Copy ${value}`}
      aria-label={`Copy sign-up link ${value}`}
      onClick={async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        } catch {
          /* clipboard blocked: the link is in the drawer */
        }
      }}
      className="rounded p-0.5 text-ui-muted hover:bg-ui-sunken hover:text-ui-fg"
    >
      {copied ? <Check size={13} aria-hidden="true" /> : <Link2 size={13} aria-hidden="true" />}
    </button>
  );
}
