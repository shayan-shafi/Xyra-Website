"use client";

import { useState } from "react";

// Copies `text` (a code block, a whole page as markdown). Says "copied" for 1.5 s.
export default function CopyButton({ text, label = "copy", className = "" }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          /* clipboard blocked: nothing to do */
        }
      }}
      className={`text-[12px] text-[#6b6a68] transition-colors hover:text-[#141414] ${className}`}
    >
      {done ? "copied" : label}
    </button>
  );
}
