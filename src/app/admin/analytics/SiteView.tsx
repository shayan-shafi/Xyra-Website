import type { ReactNode } from "react";
import { Delta, Pill, Section, Stack, cx, fmtInt, type DeltaProps } from "../_ui";
import { partLabel, type HomeJourney, type StepSplit } from "./homepage";
import { headlineMeanings, NO_START_MIN, type SiteAction, type SiteHeadline, type SiteReport } from "./site";

// "Site: what's working" (site.ts builds every number). Top to bottom:
//   Do this · five headline numbers · phone vs laptop
//   Homepage, top to bottom (each part: reached → pressed Start after seeing it, by device; which Start button)
//   How far down people scroll · Pages · Where people leave to
// Server component, plain CSS bars, plain words. Every block opens with what
// it tells you, so it reads in 30 seconds.

const pct = (n: number) => `${Math.round(n)}%`;
const secs = (n: number) => (n >= 60 ? `${Math.floor(n / 60)}m ${String(Math.round(n % 60)).padStart(2, "0")}s` : `${Math.round(n)}s`);
const DOT: Record<SiteAction["tone"], string> = { bad: "bg-ui-bad", good: "bg-ui-good", info: "bg-ui-muted" };

function Bar({ value, max = 100, tone = "accent", thin }: { value: number; max?: number; tone?: "accent" | "good" | "bad" | "muted"; thin?: boolean }) {
  const w = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const color = tone === "muted" ? "rgb(var(--ui-series-other))" : `rgb(var(--ui-${tone}))`;
  return (
    <div className={cx("w-full overflow-hidden rounded-full bg-ui-sunken", thin ? "h-1.5" : "h-2.5")} aria-hidden="true">
      <div className="h-full rounded-full" style={{ width: `${value > 0 ? Math.max(1.5, w) : 0}%`, background: color }} />
    </div>
  );
}

function Lead({ children }: { children: ReactNode }) {
  return <p className="mb-3 text-[13px] leading-relaxed text-ui-fg-2">{children}</p>;
}

function Takeaway({ tone = "info", children }: { tone?: SiteAction["tone"]; children: ReactNode }) {
  return (
    <p className="mb-3 flex gap-2 text-[14px] leading-relaxed text-ui-fg">
      <span className={`mt-[8px] h-2 w-2 shrink-0 rounded-full ${DOT[tone]}`} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function Tile({ label, value, delta, meaning, attention }: { label: string; value: string; delta?: DeltaProps; meaning: string; attention?: boolean }) {
  return (
    <div className={cx("min-w-0 rounded-[10px] border bg-ui-surface px-3.5 py-3", attention ? "border-ui-bad/40" : "border-ui-line")}>
      <div className="text-[12px] font-medium text-ui-fg-2">{label}</div>
      <div className="ui-figure mt-1 text-[26px] font-semibold leading-8 text-ui-fg">{value}</div>
      <div className="min-h-4">{delta && <Delta {...delta} />}</div>
      <p className="mt-1.5 text-[12px] leading-snug text-ui-muted">{meaning}</p>
    </div>
  );
}

// ── Do this + headline ─────────────────────────────────────────────────────

function DoThis({ actions }: { actions: SiteAction[] }) {
  if (actions.length === 0) {
    return <p className="text-[14px] text-ui-fg-2">Nothing stands out: no big drop, no page wasting traffic, no leak to socials.</p>;
  }
  return (
    <ol className="grid gap-2.5 lg:grid-cols-2">
      {actions.map((a, i) => (
        <li key={a.id} className="flex gap-3 rounded-[10px] border border-ui-line bg-ui-canvas/50 px-3.5 py-3">
          <span
            className={cx(
              "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold",
              a.tone === "bad" ? "bg-ui-bad-bg text-ui-bad" : a.tone === "good" ? "bg-ui-good-bg text-ui-good" : "bg-ui-sunken text-ui-fg-2",
            )}
          >
            {i + 1}
          </span>
          <div className="min-w-0 text-[13px] leading-relaxed">
            <p className="text-ui-fg">{a.saw}</p>
            <p className="mt-1 text-ui-fg-2">
              <span className="font-semibold text-ui-fg">Try:</span> {a.tryThis}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Headline({ h, prev, vs }: { h: SiteHeadline; prev: SiteHeadline | null; vs?: string }) {
  const m = headlineMeanings(h);
  const d = (value: number | null, base: number, format: DeltaProps["format"], good: DeltaProps["good"] = "up"): DeltaProps | undefined =>
    prev && value != null && Number.isFinite(value) ? { value, base, format, good, vs } : undefined;
  return (
    <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-5">
      <Tile label="People who visited" value={fmtInt(h.visitors)} delta={d(prev && prev.visitors ? (h.visitors - prev.visitors) / prev.visitors : null, h.visitors, "pct")} meaning={m.visitors} />
      <Tile
        label="Pressed Start"
        value={pct(h.startPct)}
        delta={d(prev ? (h.startPct - prev.startPct) / 100 : null, h.visitors, "pts")}
        meaning={`${fmtInt(h.starters)} people. ${m.start}`}
      />
      <Tile label="Half of visits last under" value={h.timed ? secs(h.medianSec) : "—"} delta={d(prev && prev.timed ? h.medianSec - prev.medianSec : null, h.timed, "int")} meaning={m.time} />
      <Tile
        label="Left within 10 seconds"
        value={h.timed ? pct(h.quickPct) : "—"}
        delta={d(prev && prev.timed ? (h.quickPct - prev.quickPct) / 100 : null, h.timed, "pts", "down")}
        meaning={m.quick}
        attention={h.timed >= 30 && h.quickPct >= 30}
      />
      <Tile
        label="Read half the homepage"
        value={h.homeVisits ? pct(h.halfwayPct) : "—"}
        delta={d(prev && prev.homeVisits ? (h.halfwayPct - prev.halfwayPct) / 100 : null, h.homeVisits, "pts")}
        meaning={m.halfway}
      />
    </div>
  );
}

function Devices({ site, j }: { site: SiteReport; j: HomeJourney }) {
  const { phone, laptop } = site.byDevice;
  const known = site.headline.phonePeople + site.headline.laptopPeople;
  if (known < 10) return null;
  const rows: { name: string; h: SiteHeadline; share: number }[] = [
    { name: "Phone", h: phone, share: (site.headline.phonePeople / known) * 100 },
    { name: "Laptop / desktop", h: laptop, share: (site.headline.laptopPeople / known) * 100 },
  ];
  const cell = "px-2 py-1.5 text-right ui-num";
  return (
    <div>
      <h3 className="mb-1 text-[13px] font-semibold text-ui-fg">Phone vs laptop</h3>
      <p className="mb-2 text-[12px] text-ui-muted">Same numbers, split by device. Phones and laptops behave differently, so a fix for one may not help the other.</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-[13px]">
          <thead>
            <tr className="text-[12px] text-ui-muted">
              <th className="px-2 py-1 text-left font-medium">Device</th>
              <th className="px-2 py-1 text-right font-medium">Share of people</th>
              <th className="px-2 py-1 text-right font-medium">Pressed Start</th>
              <th className="px-2 py-1 text-right font-medium">Half of visits under</th>
              <th className="px-2 py-1 text-right font-medium">Left within 10s</th>
              <th className="px-2 py-1 text-right font-medium">Read half the homepage</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name} className="border-t border-ui-line text-ui-fg">
                <td className="px-2 py-1.5">{r.name}</td>
                <td className={cell}>{pct(r.share)}</td>
                <td className={cell}>
                  <b>{pct(r.h.startPct)}</b> <span className="text-[12px] text-ui-muted">({fmtInt(r.h.starters)})</span>
                </td>
                <td className={cell}>{r.h.timed ? secs(r.h.medianSec) : "—"}</td>
                <td className={cell}>{r.h.timed ? pct(r.h.quickPct) : "—"}</td>
                <td className={cell}>{r.h.homeVisits ? pct(r.h.halfwayPct) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {j.phoneVisits + j.laptopVisits < j.visits && (
        <p className="mt-1 text-[12px] text-ui-muted">Visits from before devices were recorded are in the totals above but in neither row.</p>
      )}
    </div>
  );
}

// ── Homepage parts ─────────────────────────────────────────────────────────

/** "25% (16)", or a dash when too few visits saw the part for a rate to mean anything. */
function StartCell({ x }: { x: StepSplit }) {
  if (x.saw < 10) return <span className="text-[12px] text-ui-muted" title="Too few visits to say">—</span>;
  return (
    <>
      {pct(x.startPct)} <span className="text-[12px] text-ui-muted">({fmtInt(x.pressedStart)})</span>
    </>
  );
}

function StartButtons({ j, split }: { j: HomeJourney; split: boolean }) {
  if (j.pressedStart === 0) return null;
  const rows = j.buttons.filter((b) => b.all > 0);
  const cell = "ui-num px-2 py-1.5 text-right text-ui-fg-2";
  return (
    <div className="mt-6">
      <h3 className="mb-1 text-[13px] font-semibold text-ui-fg">Which Start button they pressed</h3>
      <p className="mb-2 text-[12px] text-ui-muted">
        {fmtInt(j.pressedStart)} homepage visits pressed Start, counted by the first button they used. On a laptop it opens sign-up; on a phone it asks for an email and sends a laptop link.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-[13px]">
          <thead>
            <tr className="text-[12px] text-ui-muted">
              <th className="px-2 py-1 text-left font-medium">Button</th>
              <th className="px-2 py-1 text-right font-medium">Visits</th>
              {split && <th className="px-2 py-1 text-right font-medium">Phone</th>}
              {split && <th className="px-2 py-1 text-right font-medium">Laptop</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((b) => (
              <tr key={b.label} className="border-t border-ui-line">
                <td className="px-2 py-1.5 text-ui-fg">{b.label}</td>
                <td className="ui-num px-2 py-1.5 text-right font-semibold text-ui-fg">{fmtInt(b.all)}</td>
                {split && <td className={cell}>{fmtInt(b.phone)}</td>}
                {split && <td className={cell}>{fmtInt(b.laptop)}</td>}
              </tr>
            ))}
            <tr className="border-t border-ui-line">
              <td className="px-2 py-1.5 text-ui-muted">All</td>
              <td className={cell}>
                {fmtInt(j.pressedStart)} of {fmtInt(j.visits)} ({pct(j.startPct)})
              </td>
              {split && (
                <td className={cell}>
                  {fmtInt(j.phoneStarts)} of {fmtInt(j.phoneVisits)} ({pct(j.phoneStartPct)})
                </td>
              )}
              {split && (
                <td className={cell}>
                  {fmtInt(j.laptopStarts)} of {fmtInt(j.laptopVisits)} ({pct(j.laptopStartPct)})
                </td>
              )}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function HomeParts({ j }: { j: HomeJourney }) {
  if (j.visits === 0) return <p className="text-[13px] text-ui-muted">No homepage visits in this period.</p>;
  const steps = j.steps.filter((s) => s.saw > 0);
  const split = j.phoneVisits >= 10 && j.laptopVisits >= 10;
  const drop = j.biggestDrop;
  const num = "ui-num px-2 py-2 text-right text-ui-fg-2";
  const head = "px-2 py-1 text-right font-medium";
  return (
    <>
      {drop && (
        <Takeaway tone="bad">
          People stop after <b>{partLabel(drop.after)}</b>: {pct(drop.from)} of homepage visits see it, {pct(drop.to)} reach {partLabel(drop.next)}.
        </Takeaway>
      )}
      <Lead>
        Each part of the homepage, in page order. <b>Reached</b> = share of homepage visits that had that part on screen. <b>Pressed Start after seeing it</b> = of those visits, how many
        then pressed any Start button, wherever it is on the page (most parts don&apos;t have their own). People who scroll further are keener anyway, so a higher number lower down
        doesn&apos;t prove that part convinced them.
      </Lead>
      <div className="overflow-x-auto">
        <table className={cx("w-full text-[13px]", split ? "min-w-[760px]" : "min-w-[560px]")}>
          <thead>
            <tr className="text-[12px] text-ui-muted">
              <th />
              <th colSpan={split ? 3 : 1} className="px-2 pt-1 text-left font-semibold text-ui-fg-2">Reached</th>
              <th colSpan={split ? 3 : 1} className="border-l border-ui-line px-2 pt-1 text-right font-semibold text-ui-fg-2">Pressed Start after seeing it</th>
            </tr>
            <tr className="text-[12px] text-ui-muted">
              <th className="w-[28%] px-2 py-1 text-left font-medium">Part of the page</th>
              <th className="px-2 py-1 text-left font-medium">Everyone</th>
              {split && <th className={head}>Phone</th>}
              {split && <th className={head}>Laptop</th>}
              <th className={cx(head, "border-l border-ui-line")}>Everyone</th>
              {split && <th className={head}>Phone</th>}
              {split && <th className={head}>Laptop</th>}
            </tr>
          </thead>
          <tbody>
            {steps.map((s) => {
              const isDrop = drop?.after === s.section;
              return (
                <tr key={s.section} className={cx("border-t border-ui-line align-middle", isDrop && "bg-ui-bad-bg/40")}>
                  <td className="px-2 py-2">
                    <div className="text-ui-fg">{s.label}</div>
                    {(isDrop || s.hint) && (
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-ui-muted">
                        {isDrop && <Pill tone="bad">Biggest drop after this</Pill>}
                        {s.hint && <span>{s.hint}</span>}
                      </div>
                    )}
                  </td>
                  <td className="px-2 py-2">
                    <div className="flex items-center gap-2">
                      <div className="flex-1">
                        <Bar value={s.pct} tone={isDrop ? "bad" : "accent"} />
                      </div>
                      <span className="ui-num w-20 text-right text-ui-fg">
                        <b>{pct(s.pct)}</b> <span className="text-[12px] text-ui-muted">({fmtInt(s.saw)})</span>
                      </span>
                    </div>
                  </td>
                  {split && <td className={num}>{pct(s.phone.pct)}</td>}
                  {split && <td className={num}>{pct(s.laptop.pct)}</td>}
                  <td className="ui-num border-l border-ui-line px-2 py-2 text-right text-ui-fg"><StartCell x={s} /></td>
                  {split && <td className={num}><StartCell x={s.phone} /></td>}
                  {split && <td className={num}><StartCell x={s.laptop} /></td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {j.topOnly > 0 && (
        <p className="mt-2 text-[12px] text-ui-muted">
          {fmtInt(j.topOnly)} homepage visits ({pct((j.topOnly / j.visits) * 100)}) never scrolled past the top; {pct(j.startPctTopOnly)} of them pressed Start.
          {j.videoSaw >= 20 && ` ${fmtInt(j.videoUnmuted)} of ${fmtInt(j.videoSaw)} who reached the “just vent.” video turned the sound on.`}
        </p>
      )}
      <StartButtons j={j} split={split} />
    </>
  );
}

// ── Scroll depth ───────────────────────────────────────────────────────────

const DEPTH_LABEL: Record<number, string> = { 25: "A quarter down", 50: "Halfway", 75: "Three quarters", 90: "The bottom" };

function Scroll({ j }: { j: HomeJourney }) {
  if (j.visits === 0) return <p className="text-[13px] text-ui-muted">No homepage visits in this period.</p>;
  const split = j.phoneVisits >= 10 && j.laptopVisits >= 10;
  const half = j.scroll.find((s) => s.threshold === 50);
  const bottom = j.scroll.find((s) => s.threshold === 90);
  const cols: { key: "all" | "phone" | "laptop"; label: string; n: number }[] = [
    { key: "all", label: "Everyone", n: j.visits },
    ...(split ? [{ key: "phone" as const, label: "Phone", n: j.phoneVisits }, { key: "laptop" as const, label: "Laptop", n: j.laptopVisits }] : []),
  ];
  const val = (s: HomeJourney["scroll"][number], k: "all" | "phone" | "laptop") => (k === "all" ? s.allPct : k === "phone" ? s.phonePct : s.laptopPct);
  return (
    <>
      {half && (
        <Takeaway tone={half.allPct < 35 ? "bad" : "info"}>
          {pct(half.allPct)} of homepage visits get halfway down{bottom ? ` and ${pct(bottom.allPct)} reach the bottom` : ""}.
          {split && Math.abs(half.phonePct - half.laptopPct) >= 10 && ` Phones: ${pct(half.phonePct)} halfway, laptops: ${pct(half.laptopPct)}.`} Put what matters most above the halfway point.
        </Takeaway>
      )}
      <Lead>How far down the homepage visits scrolled. Each bar is of all homepage visits on that device.</Lead>
      <div className="grid gap-x-6 gap-y-1" style={{ gridTemplateColumns: `minmax(110px, auto) repeat(${cols.length}, minmax(0, 1fr))` }}>
        <div />
        {cols.map((c) => (
          <div key={c.key} className="text-[12px] font-medium text-ui-muted">
            {c.label} <span className="font-normal">({fmtInt(c.n)} visits)</span>
          </div>
        ))}
        {j.scroll.map((s) => (
          <Row key={s.threshold} label={DEPTH_LABEL[s.threshold] ?? `${s.threshold}%`}>
            {cols.map((c) => (
              <div key={c.key} className="flex items-center gap-2 py-1">
                <div className="flex-1">
                  <Bar value={val(s, c.key)} />
                </div>
                <span className="ui-num w-10 text-right text-[13px] text-ui-fg">{pct(val(s, c.key))}</span>
              </div>
            ))}
          </Row>
        ))}
      </div>
    </>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <div className="py-1 text-[13px] text-ui-fg">{label}</div>
      {children}
    </>
  );
}

// ── Pages ──────────────────────────────────────────────────────────────────

function Pages({ site }: { site: SiteReport }) {
  const rows = site.pages.slice(0, 12);
  if (rows.length === 0) return <p className="text-[13px] text-ui-muted">No page visits in this period.</p>;
  const max = Math.max(1, ...rows.map((r) => r.visits));
  const dead = site.pages.filter((p) => p.noStarts);
  const bestPage = site.pages.filter((p) => p.visits >= NO_START_MIN).sort((a, b) => b.startPct - a.startPct)[0];
  return (
    <>
      {dead.length > 0 ? (
        <Takeaway tone="bad">
          {dead.map((p) => `${p.label} (${fmtInt(p.visits)} visits)`).join(", ")} {dead.length === 1 ? "gets" : "get"} traffic but nobody pressed Start there.
          {bestPage && bestPage.starters > 0 && ` Best page for Start: ${bestPage.label}, ${pct(bestPage.startPct)} of its visits.`}
        </Takeaway>
      ) : bestPage && bestPage.starters > 0 ? (
        <Takeaway tone="good">
          Best page for Start: {bestPage.label}, {pct(bestPage.startPct)} of its visits. Every page with traffic gets some Starts.
        </Takeaway>
      ) : null}
      <Lead>
        Every page people opened, busiest first. <b>Left fast</b> = the visit saw only this page and was over in under 10 seconds. Pages with {NO_START_MIN}+ visits and no
        Starts are flagged.
      </Lead>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-[13px]">
          <thead>
            <tr className="text-[12px] text-ui-muted">
              <th className="px-2 py-1 text-left font-medium">Page</th>
              <th className="w-[24%] px-2 py-1 text-left font-medium">Visits</th>
              <th className="px-2 py-1 text-right font-medium">Half of visits under</th>
              <th className="px-2 py-1 text-right font-medium">Pressed Start</th>
              <th className="px-2 py-1 text-right font-medium">Left fast</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className={cx("border-t border-ui-line", r.noStarts && "bg-ui-bad-bg/40")}>
                <td className="px-2 py-1.5">
                  <span className="text-ui-fg">{r.label}</span>
                  {r.noStarts && (
                    <Pill tone="bad" className="ml-2">
                      Traffic, no Starts
                    </Pill>
                  )}
                </td>
                <td className="px-2 py-1.5">
                  <div className="flex items-center gap-2">
                    <div className="flex-1">
                      <Bar value={r.visits} max={max} thin />
                    </div>
                    <span className="ui-num w-12 text-right text-ui-fg">{fmtInt(r.visits)}</span>
                  </div>
                </td>
                <td className="ui-num px-2 py-1.5 text-right text-ui-fg-2">{r.timed >= 5 ? secs(r.medianSec) : "—"}</td>
                <td className={cx("ui-num px-2 py-1.5 text-right", r.noStarts ? "font-semibold text-ui-bad" : "text-ui-fg")}>
                  {r.kind === "legal" && r.starters === 0 ? "—" : `${pct(r.startPct)}`} <span className="text-[12px] font-normal text-ui-muted">({fmtInt(r.starters)})</span>
                </td>
                <td className="ui-num px-2 py-1.5 text-right text-ui-fg-2">{r.timed >= 5 ? pct(r.quickPct) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {site.pages.length > rows.length && <p className="mt-2 text-[12px] text-ui-muted">{site.pages.length - rows.length} quieter pages not shown (raw list in the details below).</p>}
    </>
  );
}

// ── Leaving the site ───────────────────────────────────────────────────────

const VERDICT: Record<"good" | "leak" | "neutral", { tone: "good" | "bad" | "neutral"; word: string }> = {
  good: { tone: "good", word: "Good" },
  leak: { tone: "bad", word: "Leak" },
  neutral: { tone: "neutral", word: "Fine" },
};

function Outbound({ site }: { site: SiteReport }) {
  const o = site.outbound;
  const max = Math.max(1, o.toApp, ...o.groups.map((g) => g.people));
  return (
    <>
      <Takeaway tone={o.socialLeak >= 5 && o.socialLeak >= o.toApp / 4 ? "bad" : o.socialLeak > 0 ? "info" : "good"}>{o.takeaway}</Takeaway>
      <Lead>
        Where people went when they left. Pressing Start takes them to the app (good). Clicking to a social site in a visit where they never pressed Start is a <b>leak</b>: they
        were pulled away before signing up.
      </Lead>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-[13px]">
          <thead>
            <tr className="text-[12px] text-ui-muted">
              <th className="px-2 py-1 text-left font-medium">Went to</th>
              <th className="w-[24%] px-2 py-1 text-left font-medium">People</th>
              <th className="px-2 py-1 text-right font-medium">Before pressing Start</th>
              <th className="px-2 py-1 text-left font-medium">Mostly from</th>
              <th className="px-2 py-1 text-right font-medium">Verdict</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-ui-line">
              <td className="px-2 py-1.5 text-ui-fg">The app, by pressing Start</td>
              <td className="px-2 py-1.5">
                <div className="flex items-center gap-2">
                  <div className="flex-1">
                    <Bar value={o.toApp} max={max} tone="good" thin />
                  </div>
                  <span className="ui-num w-12 text-right text-ui-fg">{fmtInt(o.toApp)}</span>
                </div>
              </td>
              <td className="ui-num px-2 py-1.5 text-right text-ui-muted">—</td>
              <td className="px-2 py-1.5 text-ui-muted">Start buttons</td>
              <td className="px-2 py-1.5 text-right">
                <Pill tone="good">Good</Pill>
              </td>
            </tr>
            {o.groups.map((g) => (
              <tr key={g.kind} className="border-t border-ui-line">
                <td className="px-2 py-1.5">
                  <div className="text-ui-fg">{g.label}</div>
                  {g.kind === "other" && <div className="truncate text-[12px] text-ui-muted">{g.hosts.slice(0, 4).join(", ")}</div>}
                </td>
                <td className="px-2 py-1.5">
                  <div className="flex items-center gap-2">
                    <div className="flex-1">
                      <Bar value={g.people} max={max} tone={g.verdict === "leak" ? "bad" : g.verdict === "good" ? "good" : "muted"} thin />
                    </div>
                    <span className="ui-num w-12 text-right text-ui-fg">{fmtInt(g.people)}</span>
                  </div>
                </td>
                <td className={cx("ui-num px-2 py-1.5 text-right", g.verdict === "leak" ? "font-semibold text-ui-bad" : "text-ui-fg-2")}>{fmtInt(g.beforeStart)}</td>
                <td className="px-2 py-1.5 text-ui-fg-2">{[g.fromPage, g.nearPart && `near ${g.nearPart}`].filter(Boolean).join(" · ") || "—"}</td>
                <td className="px-2 py-1.5 text-right">
                  <Pill tone={VERDICT[g.verdict].tone}>{VERDICT[g.verdict].word}</Pill>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {o.groups.length === 0 && <p className="mt-2 text-[12px] text-ui-muted">Nobody clicked a link to another site in this period.</p>}
    </>
  );
}

// ── The area ───────────────────────────────────────────────────────────────

export function SiteView({
  site,
  prev,
  j,
  actions,
  vs,
  details,
}: {
  site: SiteReport;
  prev: SiteHeadline | null;
  j: HomeJourney;
  actions: SiteAction[];
  /** "vs prev 30d" for the deltas. */
  vs?: string;
  /** Raw tables, collapsed under the last block. */
  details?: ReactNode;
}) {
  return (
    <Stack>
      <Section
        id="site"
        title="Site: what's working"
        info="Everything here is xyra.dev visits in the period picked, with the team's own visits left out. A visit = one sitting on the site; people = different browsers. Pressed Start = any Start button (or sending yourself the laptop link)."
        aside={`${fmtInt(site.headline.visitors)} people · ${fmtInt(j.visits)} homepage visits`}
      >
        <div className="flex flex-col gap-5">
          <div>
            <h3 className="mb-2 text-[13px] font-semibold text-ui-fg">Do this</h3>
            <DoThis actions={actions} />
          </div>
          <Headline h={site.headline} prev={prev} vs={vs} />
          <Devices site={site} j={j} />
        </div>
      </Section>
      <Section id="site-homepage" title="Homepage, top to bottom" aside={`${fmtInt(j.visits)} homepage visits`}>
        <HomeParts j={j} />
      </Section>
      <Section id="site-scroll" title="How far down people scroll">
        <Scroll j={j} />
      </Section>
      <Section id="site-pages" title="Pages" aside={`${site.pages.length} pages`}>
        <Pages site={site} />
      </Section>
      <Section id="site-leaving" title="Where people leave to" aside={`${fmtInt(site.outbound.people)} clicked away`} details={details} detailsLabel="Raw page addresses and link hosts">
        <Outbound site={site} />
      </Section>
    </Stack>
  );
}
