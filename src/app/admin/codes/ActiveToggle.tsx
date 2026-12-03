"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmButton } from "../_ui";

// Turn a code off (the app stops taking it) or back on. Never deletes.
export default function ActiveToggle({ code, active }: { code: string; active: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function flip() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/admin/codes/active", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, active: !active }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) setError(j.error ?? `HTTP ${res.status}`);
      else router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <ConfirmButton
        disabled={busy}
        variant={active ? "secondary" : "ghost"}
        confirmVariant={active ? "danger" : "primary"}
        question={active ? `Turn off ${code}? The app stops taking it.` : `Turn ${code} back on?`}
        confirmLabel={active ? "Turn off" : "Turn on"}
        onConfirm={flip}
      >
        {busy ? "…" : active ? "Turn off" : "Turn on"}
      </ConfirmButton>
      {error && <span className="text-[12px] text-ui-bad">{error}</span>}
    </span>
  );
}
