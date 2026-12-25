"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Laptop, Smartphone } from "lucide-react";
import {
  GROWTH_TEMPLATES,
  getGrowthTemplate,
  defaultValues,
  defaultSubject,
  defaultSections,
  resolveSections,
  missingPlaceholders,
  PER_RECIPIENT_KEYS,
  type PlaceholderDef,
} from "@/lib/growthEmailTemplates";
import {
  ActionList,
  Button,
  ButtonLink,
  Chip,
  ConfirmButton,
  Details,
  EmptyState,
  Field,
  Fields,
  InfoTip,
  Input,
  KpiRow,
  KpiTile,
  Notice,
  Overview,
  Pill,
  Segmented,
  Select,
  Skeleton,
  Stack,
  StatusLine,
  Step,
  count,
  cx,
  doThis,
  fmtAgo,
  fmtCompact,
  fmtInt,
  type Action,
  type Status,
} from "../../_ui";
import type { EmailOpsData } from "./data";
import { AutoTextarea, ImageField, ImageGalleryField } from "./fields";
import { AUDIENCES, DEFAULT_SKIP_DAYS, type AudienceKey } from "./audiences";
import { SentHistory } from "./Sent";
import { OptOuts } from "./OptOuts";
import { DRAFT_KEY, DRAFT_TEMPLATE, draftCampaignKey, draftValues, playbook, type DraftMeta, type Playbook } from "../../_ui/emailDraft";

// Email Ops: send the right email to the right people, safely.
//   Top band: last send · reachable · didn't get it · sending on/off, then Do this.
//   Composer: 1 Who · 2 Write · 3 Check (left) | sticky preview + 4 Send (right).
//   Sent: every send (row → who got it) + look up one person (Sent.tsx).
// Every network call here is user-initiated. Send = dry run ("Check
// recipients") → type the template's phrase → danger button showing the
// count. Test send, reset, AI draft, group load-over, clear and image upload
// all ask first. The server routes keep every guard (kill switch, dry-run
// token, confirm phrase, idempotency, caps); this file only adds UI confirms.

const RECIPIENTS_KEY = "xyra_growth_recipients"; // written by Users / Growth / Retention "Email selected"
const draftKey = (id: string) => `xyra_email_draft_${id}`;
const DAY = 86_400_000;

type StagedRecipient = { name: string | null; email: string; refCode: string | null };
type Draft = { subject: string; values: Record<string, string>; sections: Record<string, boolean> };
type DryRunResult = {
  counts: { requested: number; valid: number; willSend: number; skippedDuplicate: number; skippedUnknown: number; skippedInvalid: number; skippedExcluded?: number; skippedOptedOut?: number; placeholderName: number };
  willSend: string[];
  skippedDuplicate: string[];
  skippedUnknown: string[];
  skippedInvalid: string[];
  skippedExcluded?: string[];
  skippedOptedOut?: string[];
  missingAddress?: boolean;
  placeholderNameRecipients: string[];
  missingGlobals?: string[];
  inviteFallback?: { code: string | null; people: number; live: boolean } | null;
  dryRunToken?: string;
};
type GroupOption = { id: number; name: string; memberCount: number };
type Area = "who" | "write" | "check" | "send";
type Busy = "test" | "check" | "send" | "save" | "reset" | "ai" | "group" | "audience" | null;

const TEMPLATE_NAMES: Record<string, string> = {
  "alpha-invite": "Alpha Invite (retired)",
  ...Object.fromEntries(GROWTH_TEMPLATES.map((t) => [t.id, t.name])),
};

function isPerRecipient(key: string): boolean {
  return (PER_RECIPIENT_KEYS as readonly string[]).includes(key);
}

function codeDraft(id: string): Draft {
  const tpl = getGrowthTemplate(id)!;
  return { subject: defaultSubject(tpl), values: defaultValues(tpl), sections: defaultSections(tpl) };
}

function people(n: number) {
  return count(n, "person", "people");
}

export default function EmailOps({ data }: { data: EmailOpsData }) {
  const { config, runs } = data;
  const router = useRouter();
  const params = useSearchParams();

  const [templateId, setTemplateId] = useState(GROWTH_TEMPLATES[0].id);
  const tpl = getGrowthTemplate(templateId)!;

  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => Object.fromEntries(GROWTH_TEMPLATES.map((t) => [t.id, codeDraft(t.id)])));
  const draft = drafts[templateId];
  const [persistence, setPersistence] = useState<"loading" | "db" | "local">("loading");

  const [recipients, setRecipients] = useState<StagedRecipient[]>([]);
  const [loadedGroupName, setLoadedGroupName] = useState<string | null>(null);
  const [campaignKey, setCampaignKey] = useState("");
  const [retryKey, setRetryKey] = useState<string | null>(null);
  const [dry, setDry] = useState<{ sig: string; result: DryRunResult } | null>(null);
  const [testedSig, setTestedSig] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [flash, setFlashState] = useState<{ area: Area; f: Status } | null>(null);
  const [previewMode, setPreviewMode] = useState<"html" | "text">("html");
  const [device, setDevice] = useState<"desktop" | "phone">("desktop");
  const [aiPrompt, setAiPrompt] = useState("");
  // Set when a Do-this "Draft email" opened this page (?playbook=<key>): the
  // Plain Message fields hold that playbook's draft. Only fills; never sends.
  const [fromPlaybook, setFromPlaybook] = useState<{ pb: Playbook; staged: boolean } | null>(null);
  const playbookRef = useRef<{ pb: Playbook; staged: boolean } | null | undefined>(undefined);

  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [groupsState, setGroupsState] = useState<"loading" | "ready" | "setup" | "error">("loading");
  const [pickedGroup, setPickedGroup] = useState<string>("");
  const [showSaveGroup, setShowSaveGroup] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupDesc, setGroupDesc] = useState("");
  const [audienceKey, setAudienceKey] = useState<AudienceKey>(AUDIENCES[0].key);
  const [skipDays, setSkipDays] = useState(String(DEFAULT_SKIP_DAYS));

  const say = useCallback((area: Area, tone: Status["tone"], text: string) => setFlashState({ area, f: { tone, text } }), []);
  const flashFor = (area: Area) => (flash?.area === area ? flash.f : null);

  // ── Load staged recipients + drafts (local, then shared DB overrides) ───────
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(RECIPIENTS_KEY);
      if (raw) setRecipients(JSON.parse(raw) as StagedRecipient[]);
    } catch {
      /* storage blocked */
    }

    // ?playbook=<key> (from a Do-this "Draft email"): read once per page load,
    // kept in a ref so a re-run of this effect (dev Strict Mode) applies the
    // same draft instead of the saved one.
    if (playbookRef.current === undefined) {
      const url = new URL(window.location.href);
      const p = playbook(url.searchParams.get("playbook"));
      let staged = false;
      if (p) {
        try {
          const meta = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null") as DraftMeta | null;
          staged = meta?.playbook === p.key;
          sessionStorage.removeItem(DRAFT_KEY);
        } catch {
          /* storage blocked: the draft still fills, recipients may not */
        }
        // Drop ?playbook so a reload doesn't write over edits.
        url.searchParams.delete("playbook");
        window.history.replaceState(window.history.state, "", url.toString());
      }
      playbookRef.current = p ? { pb: p, staged } : null;
    }
    const pending = playbookRef.current;

    (async () => {
      const next: Record<string, Draft> = Object.fromEntries(GROWTH_TEMPLATES.map((t) => [t.id, codeDraft(t.id)]));
      for (const t of GROWTH_TEMPLATES) {
        try {
          const raw = localStorage.getItem(draftKey(t.id));
          if (raw) {
            const p = JSON.parse(raw) as Partial<Draft>;
            next[t.id] = {
              subject: p.subject ?? next[t.id].subject,
              values: { ...next[t.id].values, ...(p.values ?? {}) },
              sections: { ...next[t.id].sections, ...(p.sections ?? {}) },
            };
          }
        } catch {
          /* ignore */
        }
      }
      let mode: "db" | "local" = "local";
      try {
        const res = await fetch("/admin/growth/email/template");
        if (res.ok) {
          const json = await res.json();
          mode = json.persistence ? "db" : "local";
          if (json.overrides) {
            for (const [id, ov] of Object.entries(json.overrides as Record<string, Partial<Draft>>)) {
              if (next[id])
                next[id] = {
                  subject: ov.subject || next[id].subject,
                  values: { ...next[id].values, ...(ov.values ?? {}) },
                  sections: { ...next[id].sections, ...(ov.sections ?? {}) },
                };
            }
          }
        }
      } catch {
        /* fall back to local */
      }
      // A playbook from Do this replaces the Plain Message fields for this visit
      // only (not saved until Save is pressed). Applied after the saved drafts
      // load so they can't overwrite it.
      const fp = pending;
      if (fp && next[DRAFT_TEMPLATE]) {
        next[DRAFT_TEMPLATE] = { ...next[DRAFT_TEMPLATE], subject: fp.pb.subject, values: { ...next[DRAFT_TEMPLATE].values, ...draftValues(fp.pb) } };
      }
      setDrafts(next);
      setPersistence(mode);
      if (fp) {
        setTemplateId(DRAFT_TEMPLATE);
        setCampaignKey(draftCampaignKey(fp.pb.key));
        setAiPrompt(fp.pb.ai);
        setFromPlaybook(fp);
      }
    })();
  }, []);

  const refreshGroups = useCallback(async () => {
    try {
      const res = await fetch("/admin/growth/email/recipient-groups");
      const json = await res.json();
      if (json.setupNeeded) setGroupsState("setup");
      else if (!res.ok) setGroupsState("error");
      else {
        setGroups(((json.groups ?? []) as GroupOption[]).map((g) => ({ id: g.id, name: g.name, memberCount: g.memberCount })));
        setGroupsState("ready");
      }
    } catch {
      setGroupsState("error");
    }
  }, []);
  useEffect(() => {
    void refreshGroups();
  }, [refreshGroups]);

  // ── Deep links from Do this / Past sends / Groups (they only prefill) ──────
  useEffect(() => {
    const t = params.get("template");
    if (t && getGrowthTemplate(t)) setTemplateId(t);
    const g = params.get("group");
    if (g && /^\d+$/.test(g)) setPickedGroup(g);
    const retry = params.get("retry");
    if (retry) {
      const run = runs.find((r) => r.campaignKey === retry);
      if (run && getGrowthTemplate(run.templateId)) {
        setTemplateId(run.templateId);
        setCampaignKey(run.campaignKey);
        setRetryKey(run.campaignKey);
      }
    }
  }, [params, runs]);

  // ── Derived ─────────────────────────────────────────────────────────────────
  const suggestedKey = useMemo(() => `${templateId}-${new Date().toLocaleDateString("en-CA")}`, [templateId]);
  const effectiveKey = campaignKey.trim() || suggestedKey;

  const setSubject = useCallback((subject: string) => setDrafts((p) => ({ ...p, [templateId]: { ...p[templateId], subject } })), [templateId]);
  const setValue = useCallback(
    (key: string, val: string) => setDrafts((p) => ({ ...p, [templateId]: { ...p[templateId], values: { ...p[templateId].values, [key]: val } } })),
    [templateId],
  );
  const toggleSection = useCallback(
    (key: string) =>
      setDrafts((p) => ({ ...p, [templateId]: { ...p[templateId], sections: { ...p[templateId].sections, [key]: !(p[templateId].sections[key] !== false) } } })),
    [templateId],
  );

  const subject = draft.subject;
  const values = draft.values;
  const sections = useMemo(() => resolveSections(tpl, draft.sections), [tpl, draft.sections]);
  const html = useMemo(() => tpl.buildHtml(values, sections), [tpl, values, sections]);
  const text = useMemo(() => tpl.buildText(values, sections), [tpl, values, sections]);
  const missing = useMemo(() => missingPlaceholders(tpl, values, sections), [tpl, values, sections]);
  const subjectMissing = !subject.trim();
  const missingLabels = [...(subjectMissing ? ["Subject"] : []), ...missing.map((m) => tpl.placeholders.find((p) => p.key === m)?.label ?? m)];
  const recipientEmails = useMemo(() => recipients.map((r) => r.email), [recipients]);
  const sectionEnabled = useCallback((p: PlaceholderDef) => !p.section || sections[p.section] !== false, [sections]);

  // A recipient check / test is only valid for exactly what was checked.
  const contentSig = useMemo(() => JSON.stringify([templateId, subject, values, draft.sections]), [templateId, subject, values, draft.sections]);
  const sendSig = useMemo(() => JSON.stringify([contentSig, effectiveKey, recipientEmails]), [contentSig, effectiveKey, recipientEmails]);
  const dryRunResult = dry && dry.sig === sendSig ? dry.result : null;
  const staleCheck = !!dry && dry.sig !== sendSig;
  const tested = testedSig === contentSig;
  const contentReady = !subjectMissing && missing.length === 0;
  const willSend = dryRunResult?.counts.willSend ?? 0;
  const dryBlocked = (dryRunResult?.missingGlobals?.length ?? 0) > 0 || !!dryRunResult?.missingAddress;
  const canRealSend = config.sendsEnabled && !!dryRunResult && willSend > 0 && !dryBlocked && !busy;

  const fromLine = (() => {
    const name = (values.from_display_name ?? "").trim();
    if (templateId === "plain-message") {
      const a = (values.from_address ?? "").trim();
      return name ? `${name} <${a}>` : a;
    }
    const bare = config.growthFromEmail.replace(/^.*<([^>]+)>.*$/, "$1");
    return name ? `${name} <${bare}>` : config.growthFromEmail.includes("<") ? config.growthFromEmail : `xyra <${bare}>`;
  })();
  const preheaderLine = (values.preheader ?? "").trim();
  const visibleGlobal = tpl.placeholders.filter((p) => !isPerRecipient(p.key) && sectionEnabled(p));
  const visiblePerRecipient = tpl.placeholders.filter((p) => isPerRecipient(p.key) && sectionEnabled(p));
  const testInboxes = config.internalRecipients.length;

  // ── Actions (each one user-initiated; none run on load) ─────────────────────
  const saveDraft = useCallback(async () => {
    setBusy("save");
    try {
      localStorage.setItem(draftKey(templateId), JSON.stringify(draft));
    } catch {
      /* ignore */
    }
    try {
      const res = await fetch("/admin/growth/email/template", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templateId, subject: draft.subject, values: draft.values, sections: draft.sections }),
      });
      const json = await res.json();
      if (res.ok) {
        setPersistence("db");
        say("write", "good", "Saved for the whole team");
      } else if (res.status === 409) {
        setPersistence("local");
        say("write", "info", "Saved in this browser only (apply supabase/setup.sql §9 to share drafts)");
      } else say("write", "bad", `Save failed: ${json.error ?? res.status} (kept a copy in this browser)`);
    } catch (e) {
      say("write", "bad", `Saved in this browser only: ${String(e)}`);
    } finally {
      setBusy(null);
    }
  }, [templateId, draft, say]);

  const resetDraft = useCallback(async () => {
    setBusy("reset");
    try {
      localStorage.removeItem(draftKey(templateId));
    } catch {
      /* ignore */
    }
    try {
      await fetch("/admin/growth/email/template", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ templateId }) });
    } catch {
      /* ignore */
    }
    setDrafts((p) => ({ ...p, [templateId]: codeDraft(templateId) }));
    say("write", "info", `${tpl.name} reset to the built-in default`);
    setBusy(null);
  }, [templateId, tpl.name, say]);

  const generateDraft = useCallback(async () => {
    if (!aiPrompt.trim()) {
      say("write", "bad", "Say what the email should cover first");
      return;
    }
    setBusy("ai");
    try {
      const res = await fetch("/admin/growth/email/generate-draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templateId, prompt: aiPrompt }),
      });
      const json = await res.json();
      if (!res.ok) {
        say("write", "bad", json.setupNeeded ? json.error : `Draft failed: ${json.error ?? res.status}`);
        return;
      }
      setDrafts((p) => ({
        ...p,
        [templateId]: {
          subject: json.subject || p[templateId].subject,
          values: { ...p[templateId].values, ...(json.values ?? {}) },
          sections: { ...p[templateId].sections, ...(json.sections ?? {}) },
        },
      }));
      say("write", "good", "Draft written: read and edit every field before sending");
    } catch (e) {
      say("write", "bad", `Draft error: ${String(e)}`);
    } finally {
      setBusy(null);
    }
  }, [aiPrompt, templateId, say]);

  const testSend = useCallback(async () => {
    setBusy("test");
    const sig = contentSig;
    try {
      const res = await fetch("/admin/growth/email/test-send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templateId, subject, values, sections: draft.sections }),
      });
      const json = await res.json();
      if (!res.ok) say("check", "bad", `Test failed: ${json.error ?? res.status}`);
      else {
        setTestedSig(sig);
        say("check", "good", `Test sent to ${(json.recipients ?? []).join(", ")}`);
      }
    } catch (e) {
      say("check", "bad", `Test error: ${String(e)}`);
    } finally {
      setBusy(null);
    }
  }, [contentSig, templateId, subject, values, draft.sections, say]);

  // Dry run: the server says exactly who would get it. Sends nothing, writes nothing.
  const runDry = useCallback(async () => {
    setBusy("check");
    setDry(null);
    const sig = sendSig;
    try {
      const res = await fetch("/admin/growth/email/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templateId, subject, values, sections: draft.sections, recipients: recipientEmails, campaignKey: effectiveKey, dryRun: true }),
      });
      const json = await res.json();
      if (!res.ok) say("check", "bad", `Check failed: ${json.error ?? res.status}`);
      else {
        setDry({ sig, result: json as DryRunResult });
        setFlashState(null);
      }
    } catch (e) {
      say("check", "bad", `Check error: ${String(e)}`);
    } finally {
      setBusy(null);
    }
  }, [sendSig, templateId, subject, values, draft.sections, recipientEmails, effectiveKey, say]);

  const realSend = useCallback(async (confirmText: string) => {
    if (confirmText !== tpl.confirmPhrase) {
      say("send", "bad", `Type "${tpl.confirmPhrase}" exactly to confirm`);
      return;
    }
    setBusy("send");
    try {
      const res = await fetch("/admin/growth/email/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId,
          subject,
          values,
          sections: draft.sections,
          recipients: recipientEmails,
          campaignKey: effectiveKey,
          confirm: confirmText,
          dryRunToken: dryRunResult?.dryRunToken,
        }),
      });
      const json = await res.json();
      if (!res.ok) say("send", "bad", `Send failed: ${json.error ?? res.status}`);
      else {
        const c = json.counts;
        const parts = [
          `Sent to ${people(c.sent)}`,
          c.failed ? `${c.failed} failed` : "",
          c.skippedDuplicate ? `${c.skippedDuplicate} already had it` : "",
          c.skippedUnknown ? `${c.skippedUnknown} not xyra users` : "",
          c.skippedExcluded ? `${c.skippedExcluded} team/test/hidden skipped` : "",
          c.skippedOptedOut ? `${c.skippedOptedOut} opted out` : "",
        ].filter(Boolean);
        say("send", c.failed ? "bad" : "good", parts.join(" · "));
        setDry(null);
        setRetryKey(null);
        router.refresh(); // re-reads Past sends + the top band (GET only)
      }
    } catch (e) {
      say("send", "bad", `Send error: ${String(e)}`);
    } finally {
      setBusy(null);
    }
  }, [tpl.confirmPhrase, templateId, subject, values, draft.sections, recipientEmails, effectiveKey, dryRunResult, say, router]);

  const clearRecipients = useCallback(() => {
    setRecipients([]);
    setLoadedGroupName(null);
    try {
      sessionStorage.removeItem(RECIPIENTS_KEY);
    } catch {
      /* ignore */
    }
    say("who", "info", "Cleared the list");
  }, [say]);

  // Loading a group ONLY fills the list (and stamps last used). It never sends.
  const loadGroup = useCallback(async () => {
    const id = Number(pickedGroup);
    if (!id) return;
    setBusy("group");
    try {
      const res = await fetch(`/admin/growth/email/recipient-groups/${id}/use`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        say("who", "bad", json.error ?? `Couldn't load the group (${res.status})`);
        return;
      }
      const members = (json.group?.members ?? []) as { email: string; name: string | null }[];
      const staged: StagedRecipient[] = members.map((m) => ({ name: m.name, email: m.email, refCode: null }));
      setRecipients(staged);
      try {
        sessionStorage.setItem(RECIPIENTS_KEY, JSON.stringify(staged));
      } catch {
        /* ignore */
      }
      setLoadedGroupName(json.group?.name ?? null);
      say("who", "good", `Loaded ${people(staged.length)} from “${json.group?.name}”. Nothing was sent`);
    } catch (e) {
      say("who", "bad", `Load error: ${String(e)}`);
    } finally {
      setBusy(null);
    }
  }, [pickedGroup, say]);

  // A built-in audience ONLY fills the list. It never sends.
  const loadAudience = useCallback(async () => {
    setBusy("audience");
    try {
      const res = await fetch(`/admin/growth/email/audience?key=${audienceKey}&skipDays=${encodeURIComponent(skipDays || "0")}`);
      const json = await res.json();
      if (!res.ok) {
        say("who", "bad", json.error ?? `Couldn't load (${res.status})`);
        return;
      }
      const staged: StagedRecipient[] = (json.members as { email: string; name: string | null }[]).map((m) => ({ name: m.name, email: m.email, refCode: null }));
      setRecipients(staged);
      try {
        sessionStorage.setItem(RECIPIENTS_KEY, JSON.stringify(staged));
      } catch {
        /* ignore */
      }
      setLoadedGroupName(json.label ?? null);
      const c = json.counts as { excluded: number; optedOut: number; recent: number; invalid: number };
      const left = [
        c.recent ? `${c.recent} emailed in the last ${json.skipDays} days` : "",
        c.excluded ? `${c.excluded} team/test/hidden` : "",
        c.optedOut ? `${c.optedOut} opted out` : "",
        c.invalid ? `${c.invalid} bad addresses` : "",
      ].filter(Boolean);
      say("who", "good", `Loaded ${people(staged.length)}${left.length ? ` · left out ${left.join(", ")}` : ""}. Nothing was sent`);
    } catch (e) {
      say("who", "bad", `Load error: ${String(e)}`);
    } finally {
      setBusy(null);
    }
  }, [audienceKey, skipDays, say]);

  const saveAsGroup = useCallback(async () => {
    if (!groupName.trim()) {
      say("who", "bad", "Name the group first");
      return;
    }
    setBusy("group");
    try {
      const res = await fetch("/admin/growth/email/recipient-groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: groupName, description: groupDesc, members: recipients.map((r) => ({ email: r.email, name: r.name })) }),
      });
      const json = await res.json();
      if (!res.ok) {
        say("who", "bad", json.error ?? `Save failed (${res.status})`);
        return;
      }
      say("who", "good", `Saved ${people(json.memberCount)} as “${json.name}”`);
      setShowSaveGroup(false);
      setGroupName("");
      setGroupDesc("");
      void refreshGroups();
    } catch (e) {
      say("who", "bad", `Save error: ${String(e)}`);
    } finally {
      setBusy(null);
    }
  }, [groupName, groupDesc, recipients, refreshGroups, say]);

  // ── Top band ────────────────────────────────────────────────────────────────
  const last = runs[0] ?? null;
  const pickedGroupObj = groups.find((g) => String(g.id) === pickedGroup) ?? null;
  const now = data.generatedAt;

  // A shared draft saved after that template's last send = a draft waiting.
  const waitingDraft = data.drafts
    .filter((d) => d.updatedAt && getGrowthTemplate(d.templateId))
    .map((d) => {
      const lastOfTpl = runs.find((r) => r.templateId === d.templateId);
      return { ...d, lastSentAt: lastOfTpl?.at ?? null };
    })
    .filter((d) => !d.lastSentAt || new Date(d.updatedAt!).getTime() > new Date(d.lastSentAt).getTime())
    .filter((d) => now - new Date(d.updatedAt!).getTime() < 30 * DAY)
    .sort((a, b) => new Date(b.updatedAt!).getTime() - new Date(a.updatedAt!).getTime())[0];

  const actions: Action[] = doThis(
    !!last?.failed && getGrowthTemplate(last.templateId) !== null && retryKey !== last.campaignKey && {
      id: "retry",
      tone: "bad",
      text: `Retry the ${last.failed === 1 ? "1 person" : `${last.failed} people`} who didn't get “${last.subject || last.campaignKey}”`,
      metric: `${last.failed} failed`,
      href: `?retry=${encodeURIComponent(last.campaignKey)}#who`,
      priority: 0,
    },
    staleCheck && {
      id: "stale",
      tone: "warn",
      text: "Check recipients again: you edited since the last check",
      metric: "edited",
      href: "#check",
      priority: 1,
    },
    recipients.length > 0 && !contentReady && persistence !== "loading" && {
      id: "missing",
      tone: "warn",
      text: `Fill ${missingLabels.length === 1 ? "1 missing field" : `${missingLabels.length} missing fields`}: ${missingLabels.slice(0, 2).join(", ")}${missingLabels.length > 2 ? "…" : ""}`,
      metric: `${missingLabels.length} missing`,
      href: "#write",
      priority: 2,
    },
    !!waitingDraft && {
      id: "draft",
      tone: "info",
      text: `Send the waiting ${TEMPLATE_NAMES[waitingDraft.templateId]} draft${waitingDraft.subject ? `: “${waitingDraft.subject}”` : ""}`,
      metric: `saved ${fmtAgo(waitingDraft.updatedAt, now)}`,
      href: `?template=${waitingDraft.templateId}#write`,
      priority: 3,
    },
    recipients.length === 0 && {
      id: "pick",
      tone: "info",
      text: "Pick people on Users, or load a saved group",
      metric: "0 picked",
      href: "#who",
      priority: 4,
    },
    recipients.length > 0 && contentReady && testInboxes > 0 && !tested && {
      id: "test",
      tone: "info",
      text: "Send yourself a test of this version first",
      metric: "not tested",
      href: "#check",
      priority: 5,
    },
    testInboxes === 0 && {
      id: "no-test-inbox",
      tone: "warn",
      text: "Set GROWTH_EMAIL_TEST_RECIPIENTS so you can send tests",
      metric: "0 inboxes",
      priority: 6,
    },
    recipients.length > 0 && !config.sendsEnabled && {
      id: "sends-off",
      tone: "info",
      text: "Real sends are off: flip the kill switch to send",
      metric: "sending off",
      priority: 7,
    },
  );

  const step1Done = recipients.length > 0;
  const step2Done = persistence !== "loading" && contentReady;
  const step3Done = !!dryRunResult && willSend > 0 && !dryBlocked;

  return (
    <>
      {data.runsError && <Notice tone="warn">Couldn&apos;t read the send log: {data.runsError}</Notice>}

      <Overview
        kpis={
          <KpiRow>
            <KpiTile
              label="Last send"
              value={last ? fmtAgo(last.at, now) : "Never"}
              info="The newest send from here: when, to how many, and its subject."
              foot={last ? `${people(last.count)} · ${last.subject || TEMPLATE_NAMES[last.templateId] || last.templateId}` : "Nothing sent from here yet"}
            />
            <KpiTile
              label="Reachable"
              value={data.audience ? fmtCompact(data.audience.total) : "—"}
              info={
                data.audience
                  ? data.audience.accountsReadable
                    ? `Everyone Email Ops may email: ${fmtInt(data.audience.accounts)} with a xyra account + ${fmtInt(data.audience.waitlistOnly)} only on the waitlist. ${fmtInt(data.audience.excluded)} team, test or hidden people are left out.`
                    : "APP_SUPABASE_SERVICE_ROLE_KEY isn't set here, so app accounts can't be read and a send would skip them. Only the waitlist counts."
                  : `Couldn't count: ${data.audienceError ?? "unknown error"}`
              }
              foot={
                recipients.length > 0
                  ? `${fmtInt(recipients.length)} picked now`
                  : !data.audience
                    ? "couldn't count"
                    : data.audience.accountsReadable
                      ? `${fmtInt(data.audience.accounts)} accounts · ${fmtInt(data.audience.waitlistOnly)} waitlist`
                      : `waitlist only: app accounts unreadable`
              }
              attention={!!data.audience && !data.audience.accountsReadable}
            />
            <KpiTile
              label="Didn't get it"
              value={last?.failed != null ? fmtInt(last.failed) : "—"}
              info="People the last send set out to email but didn't reach: Resend rejected them, or the run stopped early. Re-running the same campaign key emails only them."
              foot={last ? (last.failed ? `of ${fmtInt(last.count)} in the last send` : last.failed === 0 ? "last send fully delivered" : "couldn't read the log") : "no sends yet"}
              attention={!!last?.failed}
            />
            <KpiTile
              label="Sending"
              value={config.sendsEnabled ? "On" : "Off"}
              info="Kill switch ENABLE_GROWTH_EMAIL_SENDS. Off: preview and test only, the server refuses real sends."
              foot={testInboxes ? `tests go to ${count(testInboxes, "inbox", "inboxes")}` : "no test inbox set"}
            />
          </KpiRow>
        }
        actions={<ActionList items={actions} empty="Nothing needs you: the last send reached everyone" />}
      />

      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        {/* ── Left: 1 Who · 2 Write · 3 Check ───────────────────────────────── */}
        <div className="flex min-w-0 flex-col gap-3">
          <Step
            id="who"
            n={1}
            title="Who"
            done={step1Done}
            aside={recipients.length > 0 ? <span className="ui-num">{people(recipients.length)}{loadedGroupName ? ` · ${loadedGroupName}` : ""}</span> : null}
          >
            {retryKey && (
              <Notice tone="info">
                Retrying <code className="font-mono text-[12px]">{retryKey}</code>: load the same people; anyone who already got it is skipped.{" "}
                <button
                  type="button"
                  className="underline underline-offset-2"
                  onClick={() => {
                    setRetryKey(null);
                    setCampaignKey("");
                    router.replace("/admin/growth/email", { scroll: false });
                  }}
                >
                  Stop retrying
                </button>
              </Notice>
            )}

            {recipients.length === 0 ? (
              <EmptyState
                compact
                title="No one picked yet"
                hint="Load an audience or a saved group below, or pick people on Users. Preview and tests work without anyone."
                action={<ButtonLink href="/admin/users" size="sm">Pick on Users</ButtonLink>}
              />
            ) : (
              <ul
                className="max-h-40 overflow-y-auto rounded-md border border-ui-line bg-ui-sunken/50 px-2.5 py-1.5 text-[13px]"
                aria-label="Picked recipients"
                tabIndex={0}
                data-lenis-prevent
              >
                {recipients.map((r) => (
                  <li key={r.email} className="flex justify-between gap-3 py-0.5">
                    <span className="truncate text-ui-fg-2">{r.name || "—"}</span>
                    <span className="truncate font-mono text-[12px] text-ui-muted">{r.email}</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label htmlFor="load-audience" className="sr-only">
                Audience
              </label>
              <Select size="sm" id="load-audience" value={audienceKey} onChange={(e) => setAudienceKey(e.target.value as AudienceKey)} disabled={!!busy} className="max-w-[16rem]">
                {AUDIENCES.map((a) => (
                  <option key={a.key} value={a.key}>
                    {a.label}
                  </option>
                ))}
              </Select>
              <label className="inline-flex items-center gap-1.5 text-[13px] text-ui-fg-2">
                skip if emailed in last
                <Input
                  size="sm"
                  type="number"
                  min={0}
                  max={365}
                  inputMode="numeric"
                  value={skipDays}
                  onChange={(e) => setSkipDays(e.target.value)}
                  className="w-16"
                  aria-label="Days"
                />
                days
              </label>
              {recipients.length > 0 ? (
                <ConfirmButton
                  disabled={!!busy}
                  question={`Replace the ${people(recipients.length)} picked with this audience?`}
                  confirmLabel="Replace"
                  confirmVariant="primary"
                  onConfirm={loadAudience}
                >
                  Load
                </ConfirmButton>
              ) : (
                <Button size="sm" disabled={!!busy} onClick={loadAudience}>
                  {busy === "audience" ? "Loading…" : "Load"}
                </Button>
              )}
              <InfoTip label="Audiences">Built from the live lists when you press Load. Team, test and hidden people are always left out, and a real send skips them too.</InfoTip>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label htmlFor="load-group" className="sr-only">
                Saved group
              </label>
              <Select size="sm"
                id="load-group"
                value={pickedGroup}
                onChange={(e) => setPickedGroup(e.target.value)}
                disabled={groupsState !== "ready" || groups.length === 0 || !!busy}
                className="max-w-[14rem]"
              >
                <option value="">
                  {groupsState === "loading"
                    ? "Loading groups…"
                    : groupsState === "setup"
                      ? "Groups need setup"
                      : groupsState === "error"
                        ? "Couldn't load groups"
                        : groups.length === 0
                          ? "No saved groups"
                          : "Saved group…"}
                </option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.memberCount})
                  </option>
                ))}
              </Select>
              {recipients.length > 0 ? (
                <ConfirmButton
                  disabled={!pickedGroupObj || !!busy}
                  question={`Replace the ${people(recipients.length)} picked with “${pickedGroupObj?.name}” (${pickedGroupObj?.memberCount})?`}
                  confirmLabel="Replace"
                  confirmVariant="primary"
                  onConfirm={loadGroup}
                >
                  Load
                </ConfirmButton>
              ) : (
                <Button size="sm" disabled={!pickedGroupObj || !!busy} onClick={loadGroup}>
                  {busy === "group" ? "Loading…" : "Load"}
                </Button>
              )}
              <Button size="sm" variant="ghost" disabled={recipients.length === 0} onClick={() => setShowSaveGroup((s) => !s)} aria-expanded={showSaveGroup}>
                Save as group
              </Button>
              <Link href="/admin/growth/email/groups" className="text-[13px] font-medium text-ui-accent-text hover:underline">
                Manage groups
              </Link>
              {recipients.length > 0 && (
                <span className="ml-auto">
                  <ConfirmButton variant="ghost" question={`Clear all ${people(recipients.length)}?`} confirmLabel="Clear" onConfirm={clearRecipients}>
                    Clear
                  </ConfirmButton>
                </span>
              )}
            </div>

            {showSaveGroup && (
              <div className="mt-3 grid gap-2 rounded-md border border-ui-line p-3 sm:grid-cols-2">
                <Field label="Group name" htmlFor="group-name" required missing={!groupName.trim()}>
                  <Input id="group-name" value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="Weekly update list" />
                </Field>
                <Field label="Description" htmlFor="group-desc">
                  <Input id="group-desc" value={groupDesc} onChange={(e) => setGroupDesc(e.target.value)} placeholder="Optional" />
                </Field>
                <div className="flex gap-2 sm:col-span-2">
                  <Button variant="primary" size="sm" onClick={saveAsGroup} disabled={!!busy || recipients.length === 0}>
                    Save {people(recipients.length)} as a group
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setShowSaveGroup(false)}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}
            <StatusLine status={flashFor("who")} className="mt-2" />
          </Step>

          <Step
            id="write"
            n={2}
            title="Write"
            done={step2Done}
            info={tpl.description}
            aside={persistence === "loading" ? "Loading drafts…" : persistence === "db" ? "Drafts shared with the team" : "Drafts saved in this browser"}
          >
            <div className="-mx-1 overflow-x-auto px-1 pb-1">
              <Segmented
                label="Template"
                size="md"
                value={templateId}
                onChange={setTemplateId}
                options={GROWTH_TEMPLATES.map((t) => ({ value: t.id, label: t.name }))}
              />
            </div>

            {fromPlaybook && templateId === DRAFT_TEMPLATE && (
              <div className="mt-3">
                <Notice tone={fromPlaybook.staged ? "info" : "warn"}>
                  <span className="mr-1.5 inline-block align-middle">
                    <Pill tone="warn">Draft</Pill>
                  </span>
                  <span className="font-medium">Written for: {fromPlaybook.pb.label}</span>
                  {fromPlaybook.staged ? ` (${people(recipients.length)} in step 1). ` : ". The people weren't passed along: pick them in step 1. "}
                  Read and edit every word, send yourself a test, then send. Nothing goes out until you check and confirm.
                  {config.aiDraftReady && " Want other words? “Draft it with AI” below has a prompt ready."}{" "}
                  <button type="button" onClick={() => setFromPlaybook(null)} className="font-medium underline underline-offset-2">
                    Dismiss
                  </button>
                </Notice>
              </div>
            )}

            <div className="mt-3 rounded-md border border-ui-line">
              <Details label="Draft it with AI" hint="· fills the fields, never sends" bare>
                {config.aiDraftReady ? (
                  <div className="flex flex-col gap-2">
                    <label htmlFor="ai-prompt" className="sr-only">
                      What should the email say?
                    </label>
                    <AutoTextarea
                      id="ai-prompt"
                      value={aiPrompt}
                      onChange={setAiPrompt}
                      placeholder="e.g. xyra works on laptops now, mention the new widgets, ask what they'd want next"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <ConfirmButton
                        variant="primary"
                        confirmVariant="primary"
                        disabled={!!busy || !aiPrompt.trim()}
                        question={`Overwrite the ${tpl.name} fields with an AI draft? Unsaved edits are replaced.`}
                        confirmLabel="Write draft"
                        onConfirm={generateDraft}
                      >
                        {busy === "ai" ? "Writing…" : "Write draft"}
                      </ConfirmButton>
                      <InfoTip label="AI draft">It only fills fields and never invents links. Read every field before sending.</InfoTip>
                    </div>
                  </div>
                ) : (
                  <p className="text-[13px] text-ui-fg-2">
                    Needs <code className="font-mono text-[12px]">ANTHROPIC_API_KEY</code> on the server
                  </p>
                )}
              </Details>
            </div>

            {tpl.sections.length > 0 && (
              <div className="mt-4">
                <p className="mb-1.5 text-[13px] font-medium text-ui-fg-2" id="sections-label">
                  Include
                </p>
                <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby="sections-label">
                  {tpl.sections.map((s) => {
                    const on = sections[s.key] !== false;
                    return (
                      <Chip key={s.key} on={on} onClick={() => toggleSection(s.key)}>
                        {on ? "✓ " : ""}
                        {s.label}
                      </Chip>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-col gap-3 border-t border-ui-line pt-4">
              {persistence === "loading" ? (
                <div className="flex flex-col gap-3" role="status" aria-label="Loading saved drafts">
                  <Skeleton className="h-8" />
                  <Skeleton className="h-8" />
                  <Skeleton className="h-20" />
                </div>
              ) : (
                <>
                  <Field label="Subject" htmlFor="f-subject" required missing={subjectMissing}>
                    <Input id="f-subject" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject line" />
                  </Field>
                  {visibleGlobal.map((p) => {
                    const id = `f-${p.key}`;
                    const v = values[p.key] ?? "";
                    return (
                      <Field key={p.key} label={p.label} htmlFor={id} info={p.help} required={p.required} missing={p.required && !v.trim()}>
                        {p.type === "images" ? (
                          <ImageGalleryField id={id} value={v} onChange={(val) => setValue(p.key, val)} ready={config.imageUploadReady} />
                        ) : p.type === "image" ? (
                          <ImageField id={id} value={v} onChange={(url) => setValue(p.key, url)} ready={config.imageUploadReady} />
                        ) : p.type === "select" ? (
                          <Select id={id} className="w-full" value={v} onChange={(e) => setValue(p.key, e.target.value)}>
                            {(p.options ?? []).map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </Select>
                        ) : p.multiline ? (
                          <AutoTextarea id={id} value={v} onChange={(val) => setValue(p.key, val)} placeholder={p.example} />
                        ) : (
                          <Input id={id} value={v} onChange={(e) => setValue(p.key, e.target.value)} placeholder={p.example} />
                        )}
                      </Field>
                    );
                  })}
                </>
              )}
            </div>

            {visiblePerRecipient.length > 0 && persistence !== "loading" && (
              <div className="mt-4 rounded-md border border-ui-line">
                <Details label="Filled in per person" hint="· preview only" bare>
                  <div className="flex flex-col gap-3">
                    <p className="text-[12px] text-ui-muted">A real send fills these from each person&apos;s account.</p>
                    {visiblePerRecipient.map((p) => (
                      <Field key={p.key} label={p.label} htmlFor={`f-${p.key}`} info={p.help}>
                        <Input id={`f-${p.key}`} value={values[p.key] ?? ""} onChange={(e) => setValue(p.key, e.target.value)} placeholder={p.example} />
                      </Field>
                    ))}
                  </div>
                </Details>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-ui-line pt-4">
              <Button variant="primary" size="sm" onClick={saveDraft} disabled={!!busy || persistence === "loading"}>
                {busy === "save" ? "Saving…" : "Save draft"}
              </Button>
              <ConfirmButton
                variant="ghost"
                disabled={!!busy || persistence === "loading"}
                question={`Reset ${tpl.name} to the built-in default? The saved draft is deleted${persistence === "db" ? " for the whole team" : ""}.`}
                confirmLabel="Reset"
                onConfirm={resetDraft}
              >
                Start over from default
              </ConfirmButton>
            </div>
            <StatusLine status={flashFor("write")} className="mt-2" />
          </Step>

          <Step id="check" n={3} title="Check" done={step3Done} info="Send a test to the team inboxes, then ask the server exactly who would get it. Neither emails anyone outside the team.">
            <ul className="flex flex-col gap-1.5 text-[13px]">
              <li className="flex items-center gap-2">
                <span className={cx("h-2 w-2 shrink-0 rounded-full", contentReady ? "bg-ui-good" : "bg-ui-warn-mark")} aria-hidden="true" />
                {contentReady ? (
                  <span className="text-ui-fg-2">Every required field is filled</span>
                ) : (
                  <span className="text-ui-fg">
                    Still needed: {missingLabels.join(", ")}{" "}
                    <a href="#write" className="text-ui-accent-text hover:underline">
                      Fill
                    </a>
                  </span>
                )}
              </li>
              <li className="flex items-center gap-2">
                <span className={cx("h-2 w-2 shrink-0 rounded-full", tested ? "bg-ui-good" : "bg-ui-muted")} aria-hidden="true" />
                <span className="text-ui-fg-2">{tested ? "Test of this version sent" : "No test of this version yet"}</span>
              </li>
            </ul>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {testInboxes > 0 ? (
                <ConfirmButton
                  disabled={!!busy}
                  question={
                    <>
                      Email a [TEST] copy to {config.internalRecipients.join(", ")}?
                    </>
                  }
                  confirmLabel="Send test"
                  confirmVariant="primary"
                  onConfirm={testSend}
                >
                  {busy === "test" ? "Sending test…" : `Send test to ${count(testInboxes, "team inbox", "team inboxes")}`}
                </ConfirmButton>
              ) : (
                <span className="text-[13px] text-ui-warn">No test inbox: set GROWTH_EMAIL_TEST_RECIPIENTS</span>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={runDry}
                disabled={!!busy || recipients.length === 0 || !config.sendsEnabled}
                title={!config.sendsEnabled ? "Real sends are off" : recipients.length === 0 ? "Pick people first" : undefined}
              >
                {busy === "check" ? "Checking…" : dryRunResult ? "Check again" : "Check recipients"}
              </Button>
              <InfoTip label="Check recipients">A dry run: the server works out who would get it and who is skipped. It sends and saves nothing.</InfoTip>
            </div>
            <p className="mt-1.5 truncate text-[12px] text-ui-muted">
              From {fromLine}
              {config.usingFallbackSender && <span className="text-ui-warn"> · set GROWTH_EMAIL_FROM for a dedicated sender</span>}
            </p>

            {staleCheck && !dryRunResult && <p className="mt-2 text-[13px] text-ui-warn">You edited since the last check: check again before sending.</p>}

            {dryRunResult && <DryRunSummary r={dryRunResult} labelOf={(k) => tpl.placeholders.find((p) => p.key === k)?.label ?? k} />}

            <div className="mt-3 rounded-md border border-ui-line">
              <Details label="Campaign key" hint={<span className="font-mono text-[12px]">· {effectiveKey}</span>} bare>
                <Field label="Campaign key" htmlFor="campaign-key" info="Nobody gets the same campaign key twice. Change it to send this again to people who already got it; reuse it to retry only those who didn't.">
                  <Input
                    id="campaign-key"
                    className="font-mono text-[13px]"
                    value={campaignKey}
                    onChange={(e) => setCampaignKey(e.target.value)}
                    placeholder={suggestedKey}
                    spellCheck={false}
                  />
                </Field>
              </Details>
            </div>
            <StatusLine status={flashFor("check")} className="mt-2" />
          </Step>
        </div>

        {/* ── Right: sticky preview + 4 Send ─────────────────────────────────── */}
        <div className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto" data-lenis-prevent>
          <section aria-label="Preview" className="min-w-0 rounded-[10px] border border-ui-line bg-ui-surface">
            <header className="flex min-h-[44px] flex-wrap items-center gap-2 px-4 pt-3 sm:px-5">
              <h2 className="text-[14px] font-semibold text-ui-fg">Preview</h2>
              <div className="ml-auto flex flex-wrap items-center gap-1.5">
                <Segmented
                  label="Device"
                  value={device}
                  onChange={setDevice}
                  options={[
                    { value: "desktop", label: "Laptop" },
                    { value: "phone", label: "Phone" },
                  ]}
                />
                <Segmented
                  label="Format"
                  value={previewMode}
                  onChange={setPreviewMode}
                  options={[
                    { value: "html", label: "Email" },
                    { value: "text", label: "Text only" },
                  ]}
                />
              </div>
            </header>
            <div className="px-4 pb-4 pt-2 sm:px-5">
              {/* How it looks in the inbox list */}
              <div className="mb-2 rounded-md border border-ui-line px-3 py-2">
                <div className="flex justify-between gap-3">
                  <p className="truncate text-[13px] font-semibold text-ui-fg">{fromLine.replace(/\s*<[^>]+>$/, "") || fromLine}</p>
                  <p className="shrink-0 text-[12px] text-ui-muted">now</p>
                </div>
                <p className="truncate text-[13px] text-ui-fg">{subject || <span className="italic text-ui-bad">No subject yet</span>}</p>
                <p className="truncate text-[13px] text-ui-muted">{preheaderLine || <span className="opacity-70">No preview text: inboxes show the first line</span>}</p>
              </div>
              {!contentReady && persistence !== "loading" && (
                <p className="mb-2 text-[12px] text-ui-warn">Still needed: {missingLabels.join(", ")}</p>
              )}
              <div className={cx("mx-auto transition-[max-width]", device === "phone" ? "max-w-[390px]" : "max-w-none")}>
                <div className="mb-1 flex items-center gap-1 text-[12px] text-ui-muted" aria-hidden="true">
                  {device === "phone" ? <Smartphone size={12} /> : <Laptop size={12} />}
                  {device === "phone" ? "390px" : "Full width"}
                </div>
                {previewMode === "html" ? (
                  <iframe
                    title="Email preview"
                    srcDoc={html}
                    sandbox="allow-popups allow-popups-to-escape-sandbox"
                    className="h-[max(360px,calc(100vh-520px))] w-full rounded-md border border-ui-line bg-white"
                  />
                ) : (
                  <pre className="h-[max(360px,calc(100vh-520px))] w-full overflow-auto whitespace-pre-wrap rounded-md border border-ui-line bg-ui-sunken p-3 text-[12px] text-ui-fg-2" tabIndex={0} data-lenis-prevent>
                    {text}
                  </pre>
                )}
              </div>
            </div>
          </section>

          <Step id="send" n={4} title="Send" info="Real email to real people. Needs a fresh recipient check and the typed phrase; the server re-checks both.">
            {!config.sendsEnabled ? (
              <p className="flex items-center gap-2 text-[13px] text-ui-fg-2">
                <Pill>off</Pill>
                Real sends are off: set <code className="font-mono text-[12px]">ENABLE_GROWTH_EMAIL_SENDS=true</code>
              </p>
            ) : recipients.length === 0 ? (
              <p className="text-[13px] text-ui-muted">Pick people in step 1</p>
            ) : !dryRunResult ? (
              <p className="text-[13px] text-ui-muted">
                {staleCheck ? "Edited since the check: " : ""}
                <a href="#check" className="font-medium text-ui-accent-text hover:underline">
                  Check recipients
                </a>{" "}
                (step 3) to unlock sending
              </p>
            ) : willSend === 0 ? (
              <p className="text-[13px] text-ui-fg-2">No one left to send to: everyone was skipped</p>
            ) : dryBlocked ? (
              <p className="text-[13px] text-ui-bad">Fix what step 3 flags, then check again</p>
            ) : (
              <div className="flex flex-col gap-2.5">
                <Fields
                  items={[
                    { label: "Email", value: subject },
                    { label: "From", value: fromLine },
                    { label: "To", value: <strong className="font-semibold">{people(willSend)}</strong> },
                    { label: "Campaign", value: effectiveKey, mono: true },
                  ]}
                />
                <ConfirmButton
                  block
                  size="md"
                  variant="danger"
                  phrase={tpl.confirmPhrase}
                  disabled={!canRealSend}
                  question={`Email ${people(willSend)} now? It can't be undone.`}
                  confirmLabel={`Send to ${people(willSend)}`}
                  onConfirm={(typed) => void realSend(typed)}
                >
                  {busy === "send" ? "Sending…" : `Send to ${people(willSend)}…`}
                </ConfirmButton>
              </div>
            )}
            <StatusLine status={flashFor("send")} className="mt-2" />
          </Step>
        </div>
      </div>

      <div className="mt-3">
        <SentHistory
          runs={runs}
          logged={data.logged}
          error={data.runsError}
          templateName={(id) => TEMPLATE_NAMES[id] ?? id}
          canRetry={(id) => getGrowthTemplate(id) !== null}
        />
      </div>
      <div className="mt-3">
        <OptOuts />
      </div>
    </>
  );
}

function DryRunSummary({ r, labelOf }: { r: DryRunResult; labelOf: (key: string) => string }) {
  const lines: { tone: "good" | "warn" | "bad" | "info"; text: ReactNode }[] = [];
  lines.push({ tone: r.counts.willSend > 0 ? "good" : "warn", text: <strong className="font-semibold">{people(r.counts.willSend)} will get it</strong> });
  if (r.counts.skippedDuplicate > 0) lines.push({ tone: "info", text: `${r.counts.skippedDuplicate} already got this campaign: skipped` });
  if (r.skippedUnknown.length > 0) lines.push({ tone: "warn", text: `${r.skippedUnknown.length} aren't xyra users: skipped` });
  if (r.skippedInvalid.length > 0) lines.push({ tone: "bad", text: `${r.skippedInvalid.length} aren't real addresses: skipped` });
  if ((r.skippedExcluded?.length ?? 0) > 0) lines.push({ tone: "info", text: `${r.skippedExcluded!.length} are team, test or hidden: skipped (they get tests)` });
  if ((r.skippedOptedOut?.length ?? 0) > 0) lines.push({ tone: "info", text: `${r.skippedOptedOut!.length} opted out: skipped` });
  if (r.missingAddress) lines.push({ tone: "bad", text: "No postal address set (EMAIL_POSTAL_ADDRESS): real sends are blocked" });
  if (r.counts.placeholderName > 0) lines.push({ tone: "info", text: `${r.counts.placeholderName} have no name: greeting says “Hey,”` });
  const f = r.inviteFallback;
  if (f && f.people > 0) {
    if (!f.code) lines.push({ tone: "info", text: `${f.people} have no account and no shared code is set: no invite block` });
    else if (f.live) lines.push({ tone: "info", text: `${f.people} have no account: their invite link uses ${f.code}` });
    else lines.push({ tone: "bad", text: `${f.code} isn't a working code: ${f.people} would get a dead invite link` });
  }
  if ((r.missingGlobals?.length ?? 0) > 0) lines.push({ tone: "bad", text: `Fill first: ${r.missingGlobals!.map(labelOf).join(", ")}` });
  const DOT = { good: "bg-ui-good", warn: "bg-ui-warn-mark", bad: "bg-ui-bad", info: "bg-ui-muted" } as const;
  const skippedAny = r.skippedDuplicate.length + r.skippedUnknown.length + r.skippedInvalid.length + (r.skippedExcluded?.length ?? 0) + (r.skippedOptedOut?.length ?? 0) > 0;

  return (
    <div className="mt-3 rounded-md border border-ui-line bg-ui-sunken/50 px-3 py-2" role="status">
      <ul className="flex flex-col gap-1 text-[13px]">
        {lines.map((l, i) => (
          <li key={i} className="flex items-start gap-2">
            <span className={cx("mt-1.5 h-2 w-2 shrink-0 rounded-full", DOT[l.tone])} aria-hidden="true" />
            <span className={cx(l.tone === "bad" ? "text-ui-bad" : "text-ui-fg")}>{l.text}</span>
          </li>
        ))}
      </ul>
      {(r.willSend.length > 0 || skippedAny) && (
        <details className="mt-1.5 text-[12px]">
          <summary className="cursor-pointer text-ui-accent-text">Show addresses</summary>
          <div className="mt-1 flex max-h-40 flex-col gap-1.5 overflow-y-auto font-mono text-ui-fg-2" data-lenis-prevent>
            {r.willSend.length > 0 && <p><span className="font-sans text-ui-muted">Will get it: </span>{r.willSend.join(", ")}</p>}
            {r.skippedDuplicate.length > 0 && <p><span className="font-sans text-ui-muted">Already had it: </span>{r.skippedDuplicate.join(", ")}</p>}
            {r.skippedUnknown.length > 0 && <p><span className="font-sans text-ui-muted">Not xyra users: </span>{r.skippedUnknown.join(", ")}</p>}
            {r.skippedInvalid.length > 0 && <p><span className="font-sans text-ui-muted">Not real addresses: </span>{r.skippedInvalid.join(", ")}</p>}
            {(r.skippedExcluded?.length ?? 0) > 0 && <p><span className="font-sans text-ui-muted">Team, test or hidden: </span>{r.skippedExcluded!.join(", ")}</p>}
            {(r.skippedOptedOut?.length ?? 0) > 0 && <p><span className="font-sans text-ui-muted">Opted out: </span>{r.skippedOptedOut!.join(", ")}</p>}
          </div>
        </details>
      )}
    </div>
  );
}
