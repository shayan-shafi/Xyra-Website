"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Select } from "../_ui";

// Roster ↔ saved Email Ops groups:
//  • "Show group": filter the roster to a group's members (so you can see and
//    edit who's in it), with "Remove from group" for the selected people.
//  • "Add to group": add the people shown/selected to an existing group.
//    The server skips anyone already in it and says how many were new.

const API = "/admin/growth/email/recipient-groups";
type Summary = { id: number; name: string; memberCount: number };
type Person = { email: string; name: string | null };

export type GroupFilter = { id: number; name: string; emails: Set<string> } | null;

export default function GroupTools({
  targets,
  selectedCount,
  filter,
  onFilter,
  onMsg,
}: {
  targets: Person[];
  selectedCount: number;
  filter: GroupFilter;
  onFilter: (f: GroupFilter) => void;
  onMsg: (m: string) => void;
}) {
  const [groups, setGroups] = useState<Summary[]>([]);
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);

  const loadGroups = useCallback(async () => {
    try {
      const res = await fetch(API);
      const json = await res.json();
      if (res.ok) setGroups((json.groups ?? []) as Summary[]);
    } catch {
      /* the buttons just stay empty */
    }
  }, []);
  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  const show = useCallback(
    async (id: number) => {
      setBusy(true);
      try {
        const res = await fetch(`${API}/${id}`);
        const json = await res.json();
        if (!res.ok) return onMsg(json.error ?? `Couldn't open the group (${res.status})`);
        const g = json.group as { id: number; name: string; members: { email: string }[] };
        onFilter({ id: g.id, name: g.name, emails: new Set(g.members.map((m) => m.email.toLowerCase())) });
      } catch (e) {
        onMsg(`Couldn't open the group: ${String(e)}`);
      } finally {
        setBusy(false);
      }
    },
    [onFilter, onMsg],
  );

  const patch = useCallback(
    async (id: number, body: Record<string, unknown>) => {
      setBusy(true);
      try {
        const res = await fetch(`${API}/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        const json = await res.json();
        if (!res.ok) {
          onMsg(json.error ?? `Update failed (${res.status})`);
          return null;
        }
        void loadGroups();
        return json as { group: { id: number; name: string; members: { email: string }[] }; added?: number; alreadyIn?: number };
      } catch (e) {
        onMsg(`Update error: ${String(e)}`);
        return null;
      } finally {
        setBusy(false);
      }
    },
    [loadGroups, onMsg],
  );

  const addTo = async () => {
    const id = Number(pick);
    const g = groups.find((x) => x.id === id);
    if (!g || targets.length === 0) return;
    const r = await patch(id, { addMembers: targets.map((t) => ({ email: t.email, name: t.name })) });
    if (!r) return;
    onMsg(
      `“${g.name}”: added ${r.added ?? 0} new${r.alreadyIn ? `, ${r.alreadyIn} were already in it (skipped)` : ""}. It now has ${r.group.members.length}.`,
    );
    if (filter?.id === id) onFilter({ id, name: g.name, emails: new Set(r.group.members.map((m) => m.email.toLowerCase())) });
  };

  const removeFrom = async () => {
    if (!filter || selectedCount === 0) return;
    const r = await patch(filter.id, { removeEmails: targets.map((t) => t.email) });
    if (!r) return;
    onMsg(`Removed ${targets.length} from “${filter.name}”. It now has ${r.group.members.length}.`);
    onFilter({ ...filter, emails: new Set(r.group.members.map((m) => m.email.toLowerCase())) });
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Select
        size="sm"
        aria-label="Saved group"
        value={pick}
        onChange={(e) => setPick(e.target.value)}
        className="w-44"
      >
        <option value="">Saved group…</option>
        {groups.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name} ({g.memberCount})
          </option>
        ))}
      </Select>
      <Button size="sm" variant="secondary" onClick={addTo} disabled={busy || !pick || targets.length === 0} title="Add the people shown (or selected) to this group. Anyone already in it is skipped.">
        Add {selectedCount > 0 ? "selected" : "these"} ({targets.length})
      </Button>
      <Button size="sm" variant="secondary" onClick={() => show(Number(pick))} disabled={busy || !pick} title="Show only this group's members in the roster">
        Show group
      </Button>
      {filter && (
        <Button size="sm" variant="secondary" onClick={removeFrom} disabled={busy || selectedCount === 0} title="Tick people in the roster, then remove them from this group">
          Remove selected from group
        </Button>
      )}
    </div>
  );
}
