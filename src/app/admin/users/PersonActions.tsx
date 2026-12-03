"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { ConfirmButton, Input, StatusLine, fmtDate, type Status } from "../_ui";
import type { AlphaUser } from "./data";

// Roster drawer actions: Hide from stats / Unhide (site table
// admin_hidden_people, every tab honours it), and Delete from waitlist for
// waitlist-only rows. App accounts are never deleted here: that's the app's job.

const HIDDEN_API = "/admin/users/hidden";
const WAITLIST_API = "/admin/users/waitlist";

async function call(url: string, method: "POST" | "DELETE", body: unknown): Promise<string | null> {
  try {
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    return res.ok ? null : (json.error as string | undefined) ?? `Failed (${res.status})`;
  } catch (e) {
    return String(e);
  }
}

export function UnhideButton({ email, onDone }: { email: string; onDone: (s: Status) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <ConfirmButton
      disabled={busy}
      question={`Count ${email} in stats again?`}
      confirmLabel="Unhide"
      confirmVariant="primary"
      onConfirm={async () => {
        setBusy(true);
        const err = await call(HIDDEN_API, "DELETE", { email });
        setBusy(false);
        onDone(err ? { tone: "bad", text: err } : { tone: "good", text: `${email} counts again` });
        if (!err) router.refresh();
      }}
    >
      {busy ? "Unhiding…" : "Unhide"}
    </ConfirmButton>
  );
}

export function PersonActions({ u }: { u: AlphaUser }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const waitlistId = u.key.startsWith("wl:") ? Number(u.key.slice(3)) : null;

  const hide = async () => {
    setBusy(true);
    const err = await call(HIDDEN_API, "POST", { email: u.email, userId: u.hasAccount ? u.key : null, reason });
    setBusy(false);
    setStatus(err ? { tone: "bad", text: err } : { tone: "good", text: "Hidden from every tab and from real sends" });
    if (!err) router.refresh();
  };

  const del = async (typed: string) => {
    if (waitlistId == null) return;
    setBusy(true);
    const err = await call(WAITLIST_API, "DELETE", { id: waitlistId, email: u.email, confirm: typed });
    setBusy(false);
    setStatus(err ? { tone: "bad", text: err } : { tone: "good", text: `Deleted ${u.email} from the waitlist` });
    if (!err) router.refresh();
  };

  return (
    <div className="flex flex-col gap-2 border-t border-ui-line pt-3">
      {u.hidden ? (
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-ui-fg-2">
          <span>Hidden from stats{u.hiddenReason ? `: ${u.hiddenReason}` : ""}</span>
          <UnhideButton email={u.email} onDone={setStatus} />
        </div>
      ) : u.internal ? (
        <p className="text-[13px] text-ui-muted">Team or test address: always left out.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            size="sm"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason (optional)"
            aria-label="Reason for hiding"
            maxLength={300}
            className="w-auto min-w-[140px] flex-1"
          />
          <ConfirmButton
            disabled={busy}
            question={`Leave ${u.email} out of every number and real send?`}
            confirmLabel="Hide"
            confirmVariant="primary"
            onConfirm={hide}
          >
            {busy ? "Hiding…" : "Hide from stats"}
          </ConfirmButton>
        </div>
      )}
      {waitlistId != null ? (
        <div>
          <ConfirmButton
            variant="ghost"
            disabled={busy}
            phrase="delete"
            question={`Delete ${u.email} from the waitlist for good? Type delete.`}
            confirmLabel="Delete"
            onConfirm={del}
          >
            Delete from waitlist
          </ConfirmButton>
        </div>
      ) : (
        <p className="text-[12px] text-ui-muted">Accounts are deleted in the app, not here. Hiding keeps them out of stats.</p>
      )}
      <StatusLine status={status} />
    </div>
  );
}

/** Everyone hidden by hand, with Unhide. Collapsed; sits under the roster. */
export function HiddenList({ users }: { users: AlphaUser[] }) {
  const hidden = users.filter((u) => u.hidden);
  const [status, setStatus] = useState<Status | null>(null);
  return (
    <details className="group border-t border-ui-line">
      <summary className="flex min-h-[40px] cursor-pointer select-none items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-ui-fg-2 hover:text-ui-fg sm:px-5">
        <ChevronRight size={15} className="transition-transform group-open:rotate-90" aria-hidden="true" />
        Hidden from stats
        <span className="ui-num font-normal text-ui-muted">· {hidden.length}</span>
      </summary>
      <div className="px-4 pb-4 sm:px-5">
        {hidden.length === 0 ? (
          <p className="text-[13px] text-ui-muted">No one. Open a person and press Hide from stats.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-ui-line rounded-md border border-ui-line text-[13px]">
            {hidden.map((u) => (
              <li key={u.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2.5 py-1.5">
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-mono text-[12px] text-ui-fg-2">{u.email}</span>
                  <span className="ml-2 text-ui-muted">
                    {u.hasAccount ? "account" : "waitlist"}
                    {u.hiddenReason ? ` · ${u.hiddenReason}` : ""}
                    {u.lastEmailed ? ` · last emailed ${fmtDate(u.lastEmailed.at)}` : ""}
                  </span>
                </span>
                <UnhideButton email={u.email} onDone={setStatus} />
              </li>
            ))}
          </ul>
        )}
        <StatusLine status={status} className="mt-2" />
      </div>
    </details>
  );
}
