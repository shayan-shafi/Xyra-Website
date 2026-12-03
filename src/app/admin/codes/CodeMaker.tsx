"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy } from "lucide-react";
import { Button, ConfirmButton, Field, Input, Notice, Section, Segmented, StatusLine, cx, type Status } from "../_ui";
import {
  BONUS_DEFAULT,
  BONUS_MAX,
  LABEL_DEFAULT,
  LABEL_MAX,
  TITLE_MAX,
  appLinePreview,
  checkCode,
  cleanBonus,
  cleanMaxUses,
  cleanVideoSlug,
  commentLine, inviteLink,
  normalizeCode,
  suggestCode,
  trackingLinks,
} from "./codeRules";

// Make a code. Prefilled from the URL so the content factory can link here:
//   /admin/codes?video=<slug>&label=<video title>&bonus=100
// The code is suggested from the video until you type your own.

type Made = { code: string; bonus: number; label: string; video: string | null; title: string | null; warning: string | null };
type BonusChoice = "50" | "100" | "custom";

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* the text is selectable anyway */
    }
  }
  return (
    <div className="flex min-w-0 items-center gap-2">
      <div className="min-w-0 flex-1">
        <div className="text-[12px] text-ui-muted">{label}</div>
        <div className="select-all break-words text-[14px] text-ui-fg">{value}</div>
      </div>
      <Button size="sm" onClick={copy} aria-label={`Copy ${label.toLowerCase()}`}>
        {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

export { CopyRow };

export function ResultCard({ made, onAnother }: { made: Made; onAnother: () => void }) {
  const links = made.video ? trackingLinks(made.video) : null;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-mono text-[22px] font-semibold tracking-wide text-ui-fg">{made.code}</span>
        <span className="text-[13px] text-ui-muted">
          +{made.bonus} memories{made.title ? ` · ${made.title}` : ""}
        </span>
      </div>
      {made.warning && <Notice tone="warn">{made.warning}</Notice>}
      <div className="flex flex-col gap-3 rounded-md border border-ui-line bg-ui-sunken p-3">
        <CopyRow label="Sign-up link: the code applies itself, nothing to type" value={inviteLink(made.code)} />
        <CopyRow label="Pinned comment" value={commentLine(made.code, made.bonus)} />
        {links && (
          <>
            <CopyRow label="Instagram link (stories, DMs, bio)" value={links.ig} />
            <CopyRow label="X link" value={links.x} />
          </>
        )}
      </div>
      <div>
        <Button size="sm" onClick={onAnother}>
          Make another
        </Button>
      </div>
    </div>
  );
}

export default function CodeMaker({
  initial,
  taken,
}: {
  initial: { video: string; title: string; bonus: string };
  taken: string[];
}) {
  const router = useRouter();
  const startBonus = cleanBonus(initial.bonus) ?? BONUS_DEFAULT;
  const [videoRaw, setVideoRaw] = useState(cleanVideoSlug(initial.video));
  const video = cleanVideoSlug(videoRaw);
  const [title, setTitle] = useState(initial.title.slice(0, TITLE_MAX));
  const [choice, setChoice] = useState<BonusChoice>(startBonus === 50 ? "50" : startBonus === 100 ? "100" : "custom");
  const [custom, setCustom] = useState(startBonus === 50 || startBonus === 100 ? "" : String(startBonus));
  const [typedCode, setTypedCode] = useState<string | null>(null);
  const [maxUses, setMaxUses] = useState("");
  const [label, setLabel] = useState(LABEL_DEFAULT);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [madeNow, setMadeNow] = useState<string[]>([]);

  const bonus = choice === "custom" ? cleanBonus(custom) : Number(choice);
  const allTaken = useMemo(() => [...taken, ...madeNow], [taken, madeNow]);
  const suggested = useMemo(() => suggestCode(video || title, bonus ?? BONUS_DEFAULT, allTaken), [video, title, bonus, allTaken]);
  const code = typedCode ?? suggested;
  const check = checkCode(code, allTaken);
  const uses = cleanMaxUses(maxUses);
  const ready = check.ok && bonus != null && uses !== undefined && !busy;

  async function create() {
    if (!ready || !check.ok || bonus == null) return;
    setBusy(true);
    setStatus({ tone: "info", text: `Making ${check.code}…` });
    try {
      const res = await fetch("/admin/codes/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: check.code, bonus, label, maxUses, video, title }),
      });
      const j = (await res.json().catch(() => ({}))) as Partial<Made> & { error?: string };
      if (!res.ok || !j.code) {
        setStatus({ tone: "bad", text: j.error ?? `Couldn't make it (HTTP ${res.status})` });
        return;
      }
      setMade({ code: j.code, bonus: j.bonus ?? bonus, label: j.label ?? label, video: j.video ?? null, title: j.title ?? null, warning: j.warning ?? null });
      setMadeNow((m) => [...m, j.code!]);
      setStatus(null);
      router.refresh();
    } catch (e) {
      setStatus({ tone: "bad", text: `Couldn't make it: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setBusy(false);
    }
  }

  function another() {
    setMade(null);
    setTypedCode(null);
    setVideoRaw("");
    setTitle("");
    setMaxUses("");
    setStatus(null);
  }

  if (made) {
    return (
      <Section id="make" title="Code made" aside={<span className="text-ui-good">Live in the app now</span>}>
        <ResultCard made={made} onAnother={another} />
      </Section>
    );
  }

  const codeError = !check.ok && code ? check.error : null;
  return (
    <Section
      id="make"
      title="Make a code"
      info="Adds a promo code to the app. Anyone who types it under “have a code?” (or opens xyra.dev/invite/CODE) gets the extra memories. One promo code per account."
    >
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
        }}
      >
        <Field label="Video" htmlFor="c-video" info="The video's slug. Used for the code suggestion and the /go/ links.">
          <Input id="c-video" value={videoRaw} onChange={(e) => setVideoRaw(e.target.value.slice(0, 80))} onBlur={() => setVideoRaw(video)} placeholder="switched-to-claude-lost-nothing" autoComplete="off" spellCheck={false} />
        </Field>
        <Field label="What it's for" htmlFor="c-title" info="Only you see this (the video title). Kept in the site database.">
          <Input id="c-title" value={title} maxLength={TITLE_MAX} onChange={(e) => setTitle(e.target.value)} placeholder="I switched to Claude and lost nothing" autoComplete="off" />
        </Field>
        <Field label="Code" htmlFor="c-code" required missing={!code} info="4 to 16 letters or digits. Suggested from the video until you type your own.">
          <div className="flex gap-2">
            <Input
              id="c-code"
              className={cx("font-mono uppercase tracking-wide", codeError && "border-ui-bad")}
              value={code}
              maxLength={16}
              onChange={(e) => setTypedCode(normalizeCode(e.target.value))}
              aria-invalid={!!codeError}
              aria-describedby={codeError ? "c-code-err" : undefined}
              autoComplete="off"
              spellCheck={false}
            />
            {typedCode != null && suggested && typedCode !== suggested && (
              <Button size="md" variant="ghost" onClick={() => setTypedCode(null)} title={`Use ${suggested}`}>
                Suggest
              </Button>
            )}
          </div>
          {codeError && (
            <p id="c-code-err" className="mt-1 text-[12px] text-ui-bad">
              {codeError}
            </p>
          )}
        </Field>
        <Field label="Bonus memories" htmlFor={choice === "custom" ? "c-bonus" : undefined}>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented<BonusChoice>
              label="Bonus memories"
              size="md"
              value={choice}
              onChange={setChoice}
              options={[
                { value: "50", label: "50" },
                { value: "100", label: "100" },
                { value: "custom", label: "Custom" },
              ]}
            />
            {choice === "custom" && (
              <Input
                id="c-bonus"
                className={cx("w-28", bonus == null && custom && "border-ui-bad")}
                inputMode="numeric"
                value={custom}
                onChange={(e) => setCustom(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder={`1–${BONUS_MAX}`}
                aria-label={`Custom bonus, 1 to ${BONUS_MAX}`}
              />
            )}
          </div>
        </Field>
        <Field label="Max uses" htmlFor="c-max" info="Blank = no limit. The app refuses the code once this many people used it.">
          <Input
            id="c-max"
            className={cx(uses === undefined && "border-ui-bad")}
            inputMode="numeric"
            value={maxUses}
            onChange={(e) => setMaxUses(e.target.value.replace(/[^0-9]/g, ""))}
            placeholder="No limit"
          />
        </Field>
        <Field
          label="Shown to users as"
          htmlFor="c-label"
          info={`The app's promo label. People who use the code read: “${appLinePreview(label, bonus ?? BONUS_DEFAULT)}”. Keep it a name, not the video title.`}
        >
          <Input id="c-label" value={label} maxLength={LABEL_MAX} onChange={(e) => setLabel(e.target.value)} placeholder={LABEL_DEFAULT} autoComplete="off" />
        </Field>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <ConfirmButton
            variant="primary"
            confirmVariant="primary"
            size="md"
            disabled={!ready}
            question={
              <>
                Make <span className="font-mono font-medium">{check.code || "—"}</span> for +{bonus ?? "?"} memories? It works in the app right away.
              </>
            }
            confirmLabel="Make code"
            onConfirm={create}
          >
            Make code
          </ConfirmButton>
          <StatusLine status={status} />
        </div>
      </form>
    </Section>
  );
}
