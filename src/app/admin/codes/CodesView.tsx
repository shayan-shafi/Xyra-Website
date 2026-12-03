import {
  ActionList,
  CellStack,
  DataTable,
  Fields,
  KpiRow,
  KpiTile,
  Notice,
  Overview,
  Pill,
  Section,
  Stack,
  count,
  doThis,
  fmtDate,
  fmtDateTime,
  fmtInt,
  type Column,
  type Row,
} from "../_ui";
import { RANGES, type RangeKey } from "../referrals/data";
import type { CodesData } from "./data";
import { DAY, STALE_DAYS, codeCounts, staleCodes, summarize, type CodeItem } from "./stats";
import { commentLine, inviteLink, trackingLinks } from "./codeRules";
import { CopyRow } from "./CodeMaker";
import CopyLink from "./CopyLink";
import ActiveToggle from "./ActiveToggle";
import CodeMaker from "./CodeMaker";

// Codes: make a promo code for a video, then see which codes bring signups.
// Server component on the kit (see revenue/RevenueView.tsx); the form and the
// on/off buttons are the only client parts.

const Mono = ({ children }: { children: string }) => <span className="font-mono text-[12px] text-ui-fg-2">{children}</span>;

function state(c: CodeItem): { label: string; tone: "neutral" | "good" | "warn"; rank: number } {
  if (!c.active) return { label: "off", tone: "neutral", rank: 2 };
  if (c.maxUses != null && (c.capUsed ?? c.uses) >= c.maxUses) return { label: "full", tone: "warn", rank: 0 };
  return { label: "on", tone: "good", rank: 1 };
}

const kindOf = (c: CodeItem) => (c.sponsor ? "partner" : c.club ? "club" : null);

function detail(c: CodeItem) {
  const links = c.video?.slug ? trackingLinks(c.video.slug) : null;
  const real = c.redemptions.filter((r) => !r.internal);
  return (
    <Stack>
      <CopyRow label="Sign-up link: the code applies itself, nothing to type" value={inviteLink(c.code)} />
      <Fields
        items={[
          { label: "Code", value: c.code, mono: true },
          { label: "Gives", value: `+${c.bonus} memories` },
          { label: "What it's for", value: c.video?.title || "—" },
          { label: "Shown to users as", value: c.label },
          { label: "Uses", value: c.maxUses != null ? `${fmtInt(c.uses)} of ${fmtInt(c.maxUses)}` : fmtInt(c.uses) },
          { label: "New signups", value: `${fmtInt(real.filter((r) => r.isNew).length)} of ${fmtInt(real.length)} real uses` },
          { label: "Last used", value: c.lastUsedAt ? fmtDateTime(c.lastUsedAt) : "—" },
          { label: "Made", value: c.createdAt ? fmtDateTime(c.createdAt) : "—" },
          { label: "Pinned comment", value: commentLine(c.code, c.bonus) },
          ...(links ? [{ label: "Links", value: `${links.ig} · ${links.x}` }] : []),
        ]}
      />
    </Stack>
  );
}

export default function CodesView({
  data,
  range,
  initial,
}: {
  data: CodesData;
  range: RangeKey;
  initial: { video: string; title: string; bonus: string };
}) {
  const now = data.generatedAt;
  const days = RANGES.find((x) => x.key === range)!.days;
  const win = { start: days ? now - days * DAY : 0, end: now + 1 };
  const prevWin = days ? { start: win.start - days * DAY, end: win.start } : null;
  const cur = summarize(data.codes, win);
  const prev = prevWin ? summarize(data.codes, prevWin) : null;
  const vs = days ? `vs prev ${days}d` : undefined;
  const period = days ? `last ${days}d` : "all time";

  // ── Do this ─────────────────────────────────────────────────────────────────
  const stale = staleCodes(data.codes, now);
  const oldest = stale[0];
  const actions = doThis(
    stale.length > 0 && {
      id: "stale",
      tone: "warn",
      text: stale.length === 1 ? `Repost ${oldest.code} or turn it off` : `Repost or turn off ${stale.length} unused codes`,
      metric: `0 uses in ${Math.floor((now - Date.parse(oldest.createdAt!)) / DAY)}d`,
      href: "#codes",
    },
  );

  // ── table ──────────────────────────────────────────────────────────────────
  const cols: Column[] = [
    { key: "code", header: "Code", sortable: true },
    { key: "for", header: "For", sortable: true, hideBelow: "sm" },
    { key: "bonus", header: "Gives", numeric: true, sortable: true, hideBelow: "md" },
    { key: "uses", header: "Uses", numeric: true, sortable: true },
    { key: "signups", header: "Signups", numeric: true, sortable: true },
    { key: "last", header: "Last used", numeric: true, sortable: true, hideBelow: "md" },
    { key: "made", header: "Made", numeric: true, sortable: true, hideBelow: "lg" },
    { key: "state", header: "Status", sortable: true },
    { key: "act", header: <span className="sr-only">Turn on or off</span> },
  ];
  const all = { start: 0, end: now + 1 };
  const rows: Row[] = data.codes.map((c) => {
    const st = state(c);
    const n = codeCounts(c, all);
    const kind = kindOf(c);
    const forText = c.video?.title || c.video?.slug || c.label;
    return {
      id: c.code,
      muted: !c.active,
      cells: {
        code: (
          <span className="inline-flex items-center gap-1.5">
            <Mono>{c.code}</Mono>
            <CopyLink value={inviteLink(c.code)} />
          </span>
        ),
        for: (
          <CellStack
            primary={
              <span className="inline-flex items-center gap-1.5">
                <span className="truncate">{forText}</span>
                {kind && <Pill>{kind}</Pill>}
              </span>
            }
            secondary={c.video?.slug && c.video.title ? c.video.slug : undefined}
          />
        ),
        bonus: `+${fmtInt(c.bonus)}`,
        uses: c.maxUses != null ? `${fmtInt(c.uses)} / ${fmtInt(c.maxUses)}` : fmtInt(c.uses),
        signups: fmtInt(n.signups),
        last: fmtDate(c.lastUsedAt),
        made: fmtDate(c.createdAt),
        state: <Pill tone={st.tone}>{st.label}</Pill>,
        act: <ActiveToggle code={c.code} active={c.active} />,
      },
      sort: {
        code: c.code,
        for: forText,
        bonus: c.bonus,
        uses: c.uses,
        signups: n.signups,
        last: c.lastUsedAt ? Date.parse(c.lastUsedAt) : null,
        made: c.createdAt ? Date.parse(c.createdAt) : null,
        state: st.rank,
      },
      detail: detail(c),
      detailTitle: c.code,
      detailSubtitle: forText,
    };
  });
  const on = data.codes.filter((c) => c.active).length;

  return (
    <>
      <Overview
        kpis={
          <KpiRow>
            <KpiTile
              label="Codes made"
              value={fmtInt(cur.made)}
              info="Promo codes added in this period (here, or by a migration)."
              foot={`${on} on now`}
              href="#codes"
            />
            <KpiTile
              label="Uses"
              value={fmtInt(cur.uses)}
              info="Accounts that used a promo code in this period. Team and test accounts left out."
              delta={prev ? { value: cur.uses - prev.uses, base: cur.uses + prev.uses, vs } : undefined}
              foot={days ? undefined : "all time"}
            />
            <KpiTile
              label="New signups"
              value={fmtInt(cur.signups)}
              info="Uses by accounts made after the code was: people the code can take credit for."
              delta={prev ? { value: cur.signups - prev.signups, base: cur.signups + prev.signups, vs } : undefined}
              foot={cur.uses ? `${cur.signups} of ${count(cur.uses, "use")}` : undefined}
            />
            <KpiTile
              label="Best code"
              value={cur.best ? cur.best.code : "—"}
              info="Most new signups in this period (then most uses)."
              foot={cur.best ? `${count(cur.best.signups, "signup")} · ${count(cur.best.uses, "use")}` : `no uses, ${period}`}
              href="#codes"
            />
          </KpiRow>
        }
        actions={<ActionList items={actions} empty={`Nothing needs you: no code has sat unused for ${STALE_DAYS} days`} />}
      />
      <Stack>
        {!data.notesReady && (
          <Notice tone="warn" more="Run supabase/migrations/2026-12-03-admin-promo-code-notes.sql in the site Supabase project. Codes still work without it.">
            Video notes aren&apos;t saved yet: one-time setup needed.
          </Notice>
        )}
        <CodeMaker initial={initial} taken={data.taken} />
        <Section
          id="codes"
          title="Promo codes"
          info="Every promo code in the app, newest first. Uses count everyone but hidden people; signups also leave out team and test accounts. Codes are turned off, never deleted."
          aside={`${on} on · ${data.codes.length - on} off`}
          flush
        >
          <DataTable columns={cols} rows={rows} defaultSort={{ key: "made", dir: "desc" }} limit={15} empty="No promo codes yet" caption="Promo codes" />
        </Section>
      </Stack>
    </>
  );
}
