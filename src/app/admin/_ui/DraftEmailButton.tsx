"use client";

import { useState } from "react";
import { Mail } from "lucide-react";
import { cx } from "./cx";
import { buttonClass } from "./Button";
import { DRAFT_KEY, RECIPIENTS_KEY, draftHref, type DraftMeta, type DraftRecipient, type EmailDraft, type PlaybookKey } from "./emailDraft";

/**
 * Stage recipients + a playbook for Email Ops and open it. Only fills the
 * composer: nothing is sent or scheduled. Returns false when storage is
 * blocked (the caller says so; the draft text still opens from the URL).
 */
export function stageDraft(key: PlaybookKey, recipients: DraftRecipient[]): boolean {
  let ok = true;
  try {
    sessionStorage.setItem(RECIPIENTS_KEY, JSON.stringify(recipients.map((r) => ({ name: r.name, email: r.email, refCode: null }))));
    const meta: DraftMeta = { playbook: key, count: recipients.length, at: Date.now() };
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(meta));
  } catch {
    ok = false;
  }
  if (ok) window.location.href = draftHref(key);
  return ok;
}

/** The "Draft email" link under a Do-this item (and beside Roster / Tracker "Email these"). */
export function DraftEmailButton({ draft, className, label, asButton = false }: { draft: EmailDraft; className?: string; label?: string; asButton?: boolean }) {
  const [blocked, setBlocked] = useState(false);
  const n = draft.recipients.length;
  return (
    <button
      type="button"
      onClick={() => setBlocked(!stageDraft(draft.playbook, draft.recipients))}
      title={`Open Email Ops with ${n === 1 ? "this person" : `these ${n} people`} and a draft to edit. Nothing sends until you confirm.`}
      className={asButton ? buttonClass("secondary", "sm", cx("gap-1", className)) : cx("inline-flex items-center gap-1 rounded text-[12px] font-medium leading-5 text-ui-accent-text hover:underline", className)}
    >
      <Mail size={12} aria-hidden="true" />
      {blocked ? "Storage blocked: use Email these" : (label ?? `Draft email${n > 1 ? ` to ${n}` : ""}`)}
    </button>
  );
}
