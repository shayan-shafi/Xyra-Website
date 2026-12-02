"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { parseRecipientText } from "@/lib/recipientParsing";
import {
  Button,
  CellStack,
  DataTable,
  Drawer,
  EmptyState,
  Fields,
  Notice,
  Pill,
  Section,
  Segmented,
  Skeleton,
  Stack,
  buttonClass,
  count,
  fmtDate,
  fmtInt,
  type Column,
  type Row,
} from "../../../_ui";
import type { GroupSummary, GroupDetail, CampaignSummary } from "../recipient-groups/types";
import { ConfirmButton, Field, FlashLine, inputCls, type Flash } from "../ui";

// Recipient groups: reusable send lists. Groups only fill the Email Ops list;
// nothing here sends. Delete and member removal ask first; Archive is the
// recoverable option. The API lives under the sibling `recipient-groups`
// segment (a page and a route handler can't share one segment).

const API = "/admin/growth/email/recipient-groups";
const PASTE_HINT = "One per line, comma or semicolon separated, or Name <email>. Duplicates and invalid addresses are dropped.";

function people(n: number) {
  return count(n, "person", "people");
}

/** Live valid / duplicate / invalid counts for a paste box. */
function ParseCounts({ text }: { text: string }) {
  const r = useMemo(() => parseRecipientText(text), [text]);
  if (!text.trim()) return null;
  return (
    <p className="mt-1 flex flex-wrap gap-x-3 text-[12px] text-ui-muted" aria-live="polite">
      <span className="font-medium text-ui-good">{r.validCount} valid</span>
      {r.duplicateCount > 0 && <span>{count(r.duplicateCount, "duplicate")} removed</span>}
      {r.invalidCount > 0 && (
        <span className="text-ui-bad">
          {r.invalidCount} invalid: <span className="font-mono">{r.invalid.slice(0, 5).join(", ")}{r.invalid.length > 5 ? "…" : ""}</span>
        </span>
      )}
    </p>
  );
}

function GroupEditor({ id, onChanged, onGone }: { id: number; onChanged: () => void; onGone: () => void }) {
  const [detail, setDetail] = useState<GroupDetail | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [addPaste, setAddPaste] = useState("");
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadErr(null);
    try {
      const res = await fetch(`${API}/${id}`);
      const json = await res.json();
      if (!res.ok) {
        setLoadErr(json.error ?? `Couldn't open the group (${res.status})`);
        return;
      }
      const d = json.group as GroupDetail;
      setDetail(d);
      setName(d.name);
      setDesc(d.description ?? "");
    } catch (e) {
      setLoadErr(String(e));
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);

  const patch = useCallback(
    async (payload: Record<string, unknown>, note: string) => {
      setBusy(true);
      setFlash(null);
      try {
        const res = await fetch(`${API}/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
        const json = await res.json();
        if (!res.ok) {
          setFlash({ tone: "bad", text: json.error ?? `Update failed (${res.status})` });
          return false;
        }
        if (json.group) setDetail(json.group as GroupDetail);
        setFlash({ tone: "good", text: note });
        onChanged();
        return true;
      } catch (e) {
        setFlash({ tone: "bad", text: `Update error: ${String(e)}` });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [id, onChanged],
  );

  const del = useCallback(async () => {
    setBusy(true);
    setFlash(null);
    try {
      const res = await fetch(`${API}/${id}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) {
        setFlash({ tone: "bad", text: json.error ?? "Delete failed" });
        return;
      }
      onGone();
    } catch (e) {
      setFlash({ tone: "bad", text: `Delete error: ${String(e)}` });
    } finally {
      setBusy(false);
    }
  }, [id, onGone]);

  if (loadErr)
    return (
      <EmptyState compact title="Couldn't open this group" hint={loadErr} action={<Button size="sm" onClick={load}>Try again</Button>} />
    );
  if (!detail)
    return (
      <div className="flex flex-col gap-3" role="status" aria-label="Loading group">
        <Skeleton className="h-8" />
        <Skeleton className="h-8" />
        <Skeleton className="h-24" />
      </div>
    );

  const archived = !!detail.archivedAt;
  return (
    <Stack className="gap-4">
      <Fields
        items={[
          { label: "People", value: fmtInt(detail.members.length) },
          { label: "Last used", value: fmtDate(detail.lastUsedAt) },
          { label: "Created", value: fmtDate(detail.createdAt) },
          { label: "Updated", value: fmtDate(detail.updatedAt) },
        ]}
      />
      {!archived && (
        <Link href={`/admin/growth/email?group=${detail.id}#who`} className="text-[13px] font-medium text-ui-accent-text hover:underline">
          Use in Email Ops →
        </Link>
      )}

      <div className="flex flex-col gap-3">
        <Field label="Name" htmlFor={`g-name-${id}`} required missing={!name.trim()}>
          <input id={`g-name-${id}`} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Description" htmlFor={`g-desc-${id}`}>
          <input id={`g-desc-${id}`} className={inputCls} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Optional" />
        </Field>
        <Field label="Add people" htmlFor={`g-add-${id}`} info={PASTE_HINT}>
          <textarea
            id={`g-add-${id}`}
            className={`${inputCls} resize-y font-mono text-[12px]`}
            rows={3}
            value={addPaste}
            onChange={(e) => setAddPaste(e.target.value)}
            placeholder="Paste emails to add…"
          />
          <ParseCounts text={addPaste} />
        </Field>
        <div>
          <Button
            variant="primary"
            size="sm"
            disabled={busy || !name.trim()}
            onClick={async () => {
              if (await patch({ name, description: desc, addEmailsText: addPaste }, "Saved")) setAddPaste("");
            }}
          >
            Save changes
          </Button>
        </div>
      </div>

      <div>
        <p className="mb-1 text-[13px] font-medium text-ui-fg-2">Members · {fmtInt(detail.members.length)}</p>
        {detail.members.length === 0 ? (
          <p className="text-[13px] text-ui-muted">No one in this group yet</p>
        ) : (
          <ul className="max-h-64 divide-y divide-ui-line overflow-y-auto rounded-md border border-ui-line" data-lenis-prevent>
            {detail.members.map((m) => (
              <li key={m.email} className="flex min-h-9 items-center gap-2 px-2.5 py-1 text-[13px]">
                {removing === m.email ? (
                  <div
                    role="group"
                    aria-label={`Remove ${m.email}`}
                    className="flex w-full flex-wrap items-center gap-2"
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setRemoving(null);
                    }}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      Remove <span className="font-mono text-[12px]">{m.email}</span>?
                    </span>
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={busy}
                      onClick={async () => {
                        await patch({ removeEmails: [m.email] }, `Removed ${m.email}`);
                        setRemoving(null);
                      }}
                    >
                      Remove
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setRemoving(null)} autoFocus>
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <>
                    <span className="min-w-0 flex-1 truncate">
                      <span className="font-mono text-[12px] text-ui-fg">{m.email}</span>
                      {m.name && <span className="ml-2 text-ui-muted">{m.name}</span>}
                    </span>
                    <button
                      type="button"
                      onClick={() => setRemoving(m.email)}
                      disabled={busy}
                      className={buttonClass("ghost", "sm", "px-1.5 text-ui-muted hover:text-ui-bad")}
                      aria-label={`Remove ${m.email}`}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-ui-line pt-4">
        <Button size="sm" disabled={busy} onClick={() => patch({ archived: !archived }, archived ? "Restored" : "Archived")}>
          {archived ? "Restore" : "Archive"}
        </Button>
        <ConfirmButton
          variant="ghost"
          className="text-ui-bad"
          disabled={busy}
          question={`Delete “${detail.name}” and its ${people(detail.members.length)} for good? Archive keeps it recoverable.`}
          confirmLabel="Delete for good"
          onConfirm={del}
        >
          Delete…
        </ConfirmButton>
      </div>
      <FlashLine flash={flash} />
    </Stack>
  );
}

export default function RecipientGroups() {
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "setup" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [scope, setScope] = useState<"active" | "all">("active");
  const [flash, setFlash] = useState<Flash | null>(null);
  const [busy, setBusy] = useState(false);

  // New group drawer
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [paste, setPaste] = useState("");

  // Rebuild from a past send
  const [campaigns, setCampaigns] = useState<CampaignSummary[] | null>(null);
  const [naming, setNaming] = useState<{ key: string; name: string } | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`${API}?archived=${scope === "all"}`);
      const json = await res.json();
      if (json.setupNeeded) {
        setState("setup");
        setGroups([]);
      } else if (!res.ok) {
        setState("error");
        setError(json.detail ?? json.error ?? `HTTP ${res.status}`);
      } else {
        setGroups(json.groups ?? []);
        setState("ready");
      }
    } catch (e) {
      setState("error");
      setError(String(e));
    }
  }, [scope]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const createGroup = useCallback(async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description: desc, emailsText: paste }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFlash({ tone: "bad", text: json.error ?? `Create failed (${res.status})` });
        return;
      }
      setFlash({ tone: "good", text: `Created “${json.name}” with ${people(json.memberCount)}` });
      setName("");
      setDesc("");
      setPaste("");
      setCreating(false);
      await refresh();
    } catch (e) {
      setFlash({ tone: "bad", text: `Create error: ${String(e)}` });
    } finally {
      setBusy(false);
    }
  }, [name, desc, paste, refresh]);

  const loadCampaigns = useCallback(async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API}/from-campaign`);
      const json = await res.json();
      if (!res.ok) {
        setFlash({ tone: "bad", text: json.error ?? "Couldn't load past sends" });
        return;
      }
      setCampaigns(json.campaigns ?? []);
    } catch (e) {
      setFlash({ tone: "bad", text: `Past sends error: ${String(e)}` });
    } finally {
      setBusy(false);
    }
  }, []);

  const createFromCampaign = useCallback(async () => {
    if (!naming || !naming.name.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`${API}/from-campaign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignKey: naming.key, name: naming.name }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFlash({ tone: "bad", text: json.error ?? "Import failed" });
        return;
      }
      setFlash({ tone: "good", text: `Created “${json.name}” with ${people(json.memberCount)} from ${naming.key}` });
      setNaming(null);
      setCampaigns(null);
      await refresh();
    } catch (e) {
      setFlash({ tone: "bad", text: `Import error: ${String(e)}` });
    } finally {
      setBusy(false);
    }
  }, [naming, refresh]);

  const onChanged = useCallback(() => void refresh(), [refresh]);
  const onGone = useCallback(() => {
    setFlash({ tone: "good", text: "Deleted" });
    void refresh();
  }, [refresh]);

  const cols: Column[] = [
    { key: "name", header: "Group", sortable: true },
    { key: "members", header: "People", numeric: true, sortable: true },
    { key: "used", header: "Last used", numeric: true, sortable: true },
    { key: "updated", header: "Updated", numeric: true, sortable: true, hideBelow: "sm" },
  ];
  const rows: Row[] = groups.map((g) => ({
    id: String(g.id),
    muted: !!g.archivedAt,
    cells: {
      name: (
        <div className="flex min-w-0 max-w-[150px] items-center gap-2 sm:max-w-[460px]">
          <CellStack primary={g.name} secondary={g.description ?? undefined} />
          {g.archivedAt && <Pill>archived</Pill>}
        </div>
      ),
      members: fmtInt(g.memberCount),
      used: fmtDate(g.lastUsedAt),
      updated: fmtDate(g.updatedAt),
    },
    sort: { name: g.name, members: g.memberCount, used: g.lastUsedAt, updated: g.updatedAt },
    detail: <GroupEditor key={g.id} id={g.id} onChanged={onChanged} onGone={onGone} />,
    detailTitle: g.name,
    detailSubtitle: `${people(g.memberCount)}${g.archivedAt ? " · archived" : ""}`,
  }));
  const totalPeople = groups.reduce((n, g) => n + g.memberCount, 0);

  return (
    <Stack>
      <FlashLine flash={flash} />
      {state === "setup" && (
        <Notice tone="warn" more={<>Apply <code className="font-mono">supabase/setup.sql §12</code> (creates the growth_recipient_groups tables).</>}>
          Recipient groups need a one-time database setup
        </Notice>
      )}
      {state === "error" && (
        <Notice tone="bad">
          Couldn&apos;t load groups: {error}{" "}
          <button type="button" className="underline underline-offset-2" onClick={() => void refresh()}>
            Try again
          </button>
        </Notice>
      )}

      <Section
        id="groups"
        title="Groups"
        info="Click a group to edit it, add or remove people, archive or delete it."
        aside={
          <>
            {state === "ready" && <span className="ui-num hidden sm:inline">{count(groups.length, "group")} · {people(totalPeople)}</span>}
            <Segmented
              label="Show"
              value={scope}
              onChange={setScope}
              options={[
                { value: "active", label: "Active" },
                { value: "all", label: "With archived" },
              ]}
            />
            <Button variant="primary" size="sm" onClick={() => setCreating(true)} disabled={state === "setup"}>
              New group
            </Button>
          </>
        }
        flush
      >
        {state === "loading" ? (
          <div className="flex flex-col gap-3 px-4 pb-4 sm:px-5" role="status" aria-label="Loading groups">
            <Skeleton className="h-5" />
            <Skeleton className="h-5" />
            <Skeleton className="h-5" />
          </div>
        ) : groups.length === 0 ? (
          <EmptyState
            compact
            title={state === "ready" ? "No groups yet" : "No groups to show"}
            hint={state === "ready" ? "Create one, or rebuild one from a past send below" : undefined}
            action={state === "ready" ? <Button size="sm" onClick={() => setCreating(true)}>New group</Button> : undefined}
          />
        ) : (
          <DataTable columns={cols} rows={rows} defaultSort={{ key: "used", dir: "desc" }} caption="Recipient groups" />
        )}
      </Section>

      <Section
        title="Rebuild from a past send"
        info="Makes a group from the people a logged send went to. Addresses aren't shown here, only counts."
        aside={
          <Button size="sm" onClick={loadCampaigns} disabled={busy || state === "setup"}>
            {campaigns ? "Refresh" : "Show past sends"}
          </Button>
        }
      >
        {!campaigns ? (
          <p className="text-[13px] text-ui-muted">Show past sends to pick one</p>
        ) : campaigns.length === 0 ? (
          <p className="text-[13px] text-ui-muted">No logged sends yet</p>
        ) : (
          <ul className="divide-y divide-ui-line">
            {campaigns.map((c) => (
              <li key={c.campaignKey} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono text-[13px] text-ui-fg">{c.campaignKey}</p>
                  <p className="text-[12px] text-ui-muted">
                    {c.templateId} · {people(c.recipientCount)} · {fmtDate(c.lastSentAt)}
                  </p>
                </div>
                {naming?.key === c.campaignKey ? (
                  <form
                    className="flex w-full flex-wrap items-center gap-2 sm:w-auto"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void createFromCampaign();
                    }}
                  >
                    <label htmlFor="from-campaign-name" className="sr-only">
                      Group name
                    </label>
                    <input
                      id="from-campaign-name"
                      className={`${inputCls} sm:w-56`}
                      value={naming.name}
                      onChange={(e) => setNaming({ key: c.campaignKey, name: e.target.value })}
                      autoFocus
                    />
                    <Button type="submit" variant="primary" size="sm" disabled={busy || !naming.name.trim()}>
                      Create group
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setNaming(null)}>
                      Cancel
                    </Button>
                  </form>
                ) : (
                  <Button size="sm" disabled={busy} onClick={() => setNaming({ key: c.campaignKey, name: c.campaignKey })}>
                    Make a group
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Drawer
        open={creating}
        onClose={() => setCreating(false)}
        title="New group"
        subtitle="Paste the people; nothing is sent"
        footer={
          <div className="flex items-center gap-2">
            <Button variant="primary" onClick={createGroup} disabled={busy || !name.trim()}>
              {busy ? "Creating…" : "Create group"}
            </Button>
            <Button variant="ghost" onClick={() => setCreating(false)}>
              Cancel
            </Button>
          </div>
        }
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void createGroup();
          }}
        >
          <Field label="Group name" htmlFor="new-name" required missing={!name.trim()}>
            <input id="new-name" data-autofocus className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Alpha Group 1" />
          </Field>
          <Field label="Description" htmlFor="new-desc">
            <input id="new-desc" className={inputCls} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Optional" />
          </Field>
          <Field label="People" htmlFor="new-paste" info={PASTE_HINT}>
            <textarea
              id="new-paste"
              className={`${inputCls} resize-y font-mono text-[12px]`}
              rows={8}
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
              placeholder={"alice@example.com\nBob Smith <bob@example.com>"}
            />
            <ParseCounts text={paste} />
          </Field>
        </form>
      </Drawer>
    </Stack>
  );
}
