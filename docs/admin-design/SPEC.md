# xyra admin — design spec

Scope: xyra.dev/admin/* (11 tabs). Readers: two founders. Goal: open a tab, know in 5 seconds how things are and what to do, then dig if you want.

- Code: `src/app/admin/_ui/` (import from `@/app/admin/_ui`)
- Live kit: `/admin/_kit` (all components, light + dark) · `/admin/_kit?view=revenue` (reference tab on sample data)
- Reference tab: `src/app/admin/revenue/` (`page.tsx` + `RevenueView.tsx`)
- Screenshots: `docs/admin-design/*.jpg` · Tab-by-tab summary and go-live steps: `docs/admin-design/OVERVIEW.md`
- Kit route folder is `src/app/admin/%5Fkit/`: a plain `_kit` folder is a private folder in the App Router and is never routed; `%5F` is Next's documented escape for a URL segment that starts with `_`, so it serves `/admin/_kit`.
- Merge note: this branch contains `cole/users-overview`. `cole/attribution-v2` was cut before it, so merging both will conflict only in `src/app/admin/users/data.ts` (keep the users-overview `Overview`/`weekly`/`active7Prev` additions and attribution-v2's source model).

---

## 1. Principles

1. **Answer first.** Every tab opens with the same band: ≤ 4 KPI tiles, then **Do this** (≤ 3 one-line actions, each carrying the number that triggered it). Everything else is below or behind a disclosure.
2. **No paragraphs on screen.** Visible explanatory text is ≤ 1 line. Definitions go in an ⓘ tooltip; method notes go under a collapsed **Details**. If you are writing a second sentence, it belongs in a tooltip.
3. **Every number has a comparison or a reason to exist.** A tile shows Δ vs the previous equal period (or vs the start of the window), and colours it only when the base is big enough to mean something.
4. **Be honest about small numbers.** Under 10, show counts ("3 of 7"), not %, and grey the delta. Unfinished periods are dotted or faded and say "so far".
5. **Colour is meaning.** Neutral greys plus one accent (data blue). Green and red appear only on deltas and states, inverted where down is good (churn, refunds). Status always has an icon or word with it.
6. **Numbers line up.** Tabular figures in tables and axes, proportional figures for big tile values, right-aligned numeric columns, one format per kind (see §6).
7. **Detail is one click away, never in the way.** Rows open a drawer; top-N lists have "Show all"; the long tail is in **Details**.
8. **Same shape everywhere.** Header → Overview → 1–2 charts → tables → Details. A founder should never have to learn a tab.

### Anti-filler rules (enforced in review)

| Don't | Do |
|---|---|
| Subtitle paragraph under the page title | `meta`: one line of freshness/scope ("Live from Stripe · 2m ago") |
| "What this means" / "How to read this" cards | ⓘ on the tile or section title, one sentence |
| Recommendations prose | **Do this** rows: imperative, ≤ 12 words, + metric chip |
| Paragraph intro above a table | Section `aside` with a count ("10 open · 1 ended") |
| Caveat walls (attribution, tracking start dates) | `<Notice>` one line + "More", or **Details → How these numbers are counted** |
| Uppercase mono eyebrow labels, serif section titles | Sentence-case 13px labels, 14px semibold section titles |
| 5+ KPI cards in two rows | ≤ 4 tiles; the rest become foot text, table columns or Details |

---

## 2. What we learned from the best (research)

Sources studied: Plausible (source code), Fathom, PostHog, Amplitude, Mixpanel, ChartMogul, Stripe Billing docs, Linear and Vercel design writing, Mercury write-ups. June.so has shut down (joined Amplitude, Aug 2025), so its reports could only be studied second-hand.

| Pattern | Who | What we took |
|---|---|---|
| Tile = label → big short value → arrow + abs Δ → muted "vs prev" | Plausible, PostHog, Stripe | `KpiTile` anatomy; arrow + unsigned value, colour by direction × goodness |
| Exact value on hover, short on tile | Plausible | `fmtCompact` on tiles, `fmtInt` in tooltips/tables |
| Comparison on by default, inside the range picker | Plausible, Stripe | Δ vs previous equal window everywhere; `RangeControl` in the header |
| Current/unfinished period drawn dotted or striped | PostHog, ChartMogul | `partialLast` on charts and sparklines |
| Funnel: ghost bar for previous step, biggest drop by **absolute** loss | Amplitude | `FunnelChart` ghost bars + "▼N" flag |
| Clickable counts → the people behind them | PostHog, ChartMogul, Stripe "Explore" | DataTable rows → Drawer; funnel/cohort cells should link to filtered Users |
| Cohort grid: size column, one hue, blanks for the future, * for running, size-weighted average from complete cells only | Mixpanel, PostHog | `CohortGrid` exactly |
| "Insufficient samples" under n≈30 | Mixpanel | `SMALL_N = 10` rule (our scale is smaller): counts, grey deltas |
| Alerts fire on rules, phrased "[metric] [moved] [Δ] to [value] vs [prev]" | Amplitude, PostHog | **Do this** rules are thresholds, not anomaly detection (too little data) |
| Top 5 + "Details" modal with the full list | Plausible | `BarList limit` + "Show all"; Section `details` |
| MRR roll-forward: new + expansion − contraction − churn | ChartMogul, Stripe | Revenue "Net new MRR" tile: "+$32 new · −$8 lost"; with ~10 customers, name the people instead of charting movements |
| Greys + one accent; green/red only on meaning | Linear, Vercel Geist, Mercury | Token set in §4 |
| Tabular numerals for all numbers in columns | Vercel Geist | `.ui-num` |
| Dimmer chrome, "don't compete for attention you haven't earned" | Linear | Sidebar on canvas colour, no icons in nav, 1px hairlines, no shadows on cards |

---

## 3. Typography

**UI and numbers: Instrument Sans** (Google Fonts via `next/font`, variable `wght` + `wdth`, one file). **Codes/IDs: JetBrains Mono** (already loaded site-wide, so free). Brand touch: the "xyra" wordmark only, in the site's Playfair.

Why Instrument Sans:
- A grotesk with character (open apertures, distinctive `a`/`g`/`y`, crisp terminals) that doesn't read as the default Inter/Geist look every generated dashboard has.
- Has `tnum` (checked with fontTools), so table columns align; default figures are proportional, which the dataviz rule wants for big tile values.
- Its width axis lets KPI figures run slightly condensed (`.ui-figure` = `font-stretch: 92%`, −0.02em), which fits more digits in a tile and gives the numbers their own voice without a second display face.
- Legible at 12–13px, which dense tables need.
- Rejected: Inter/Geist (generic, and Geist isn't in Next 14.2's font list); Space Grotesk/Manrope (overused); Hanken/Rethink (no `tnum`); Schibsted (no width axis).

| Role | Size / line | Weight | Notes |
|---|---|---|---|
| Page title | 22/28 | 600 | −0.01em |
| Section title | 14/20 | 600 | sentence case |
| Body / table | 14/20, tables 13 | 400 | |
| Label, meta, axis | 12–13 | 500 / 400 | `fg-2` or `muted`, never uppercase |
| KPI value | 28/34 | 600 | `.ui-figure` (proportional, condensed) |
| Numbers in columns | 13 | 400–500 | `.ui-num` (tabular) |
| Code / IDs | 11–12 | 400 | `font-mono` |

Only one variable file is loaded (covers 400–600 and the width axis); JetBrains Mono is reused from the root layout.

---

## 4. Colour, spacing, shape

All tokens are CSS variables on `.ui-root` (`src/app/admin/_ui/tokens.css`), stored as RGB channels and mapped into Tailwind as `ui-*` (`bg-ui-surface`, `text-ui-muted`, `bg-ui-accent/10`). Dark mode follows the OS; the sidebar toggle stores `light`/`dark` in localStorage and wins both ways.

| Token | Light | Dark | Use |
|---|---|---|---|
| canvas | `#f7f6f3` | `#0f0f10` | page, sidebar |
| surface | `#ffffff` | `#18181a` | cards, tables, drawers |
| sunken | `#f1f0ec` | `#222225` | hover rows, segmented track, chips |
| line / line-strong | `#e6e4de` / `#d3d1c9` | `#2a2a2d` / `#3e3e42` | hairlines / control borders, axis |
| fg | `#161616` (16.7:1) | `#efeee9` | primary text |
| fg-2 | `#4f4e4a` (7.7:1) | `#c3c2b9` | secondary text, labels |
| muted | `#6f6d66` (4.8:1) | `#8f8d86` | meta, axes (≥ 4.5:1 both modes) |
| **accent** | `#2a78d6` (text `#1f63b8`) | `#3987e5` (text `#6aa6f0`) | the one accent: series 1, links, focus |
| good | `#0f7a2e` on `#e6f3e9` | `#4cc764` on `#16301e` | up-is-good deltas, "paying" |
| bad | `#c0352f` on `#faeae8` | `#f07575` on `#3a1c1c` | down-is-bad deltas, failures |
| warn | `#8a5a00` on `#fcf2da`, mark `#fab219` | `#f0b429` | needs attention soon |

UI chrome is monochrome (the selected nav item is an ink pill); blue is reserved for data, links and focus, so it always means "this is the number".

**Chart palette** (fixed order, never cycled; validated with the dataviz validator: lightness band, chroma, adjacent CVD ΔE ≥ 9.1 light / 8.4 dark, normal-vision ΔE ≥ 19.3; light-mode aqua/yellow/magenta sit under 3:1, so charts always carry a legend + tooltip):

| Slot | Light | Dark | Fixed channel mapping (`SourceBadge`, keys = `Channel` in `src/lib/classifySource.ts`) |
|---|---|---|---|
| 1 blue | `#2a78d6` | `#3987e5` | x |
| 2 orange | `#eb6834` | `#d95926` | reddit |
| 3 aqua | `#1baf7a` | `#199e70` | search, ai_search |
| 4 yellow | `#eda100` | `#c98500` | email, sms |
| 5 magenta | `#e87ba4` | `#d55181` | instagram, facebook, threads |
| 6 violet | `#6250d6` | `#9085e9` | referral / invite / friend |
| other | `#a8a69e` | `#6e6d68` | tiktok, linkedin, youtube, snapchat, any raw tag, and **direct** (typed xyra.dev) |
| unknown | other at 45% + ring | same | the **unknown account** bucket (no site visit: phone app, invite link, typed app.xyra.dev), label `UNKNOWN_LABEL` |

Families share a slot (search + AI search); the label always names the channel, so colour is never the only identity. With ≤ 6 slots, a chart showing more than 6 channels folds the tail into "Other".
| prev | `#c7c5bd` | `#52514e` | previous-period comparison line (dashed) |

Sequential (cohort heat): the accent at 8% → 90% opacity over the surface; text flips to white past 50%.

**Spacing**: 4px base. Card padding 16 (20 ≥ sm). Gap between cards 12. Between page bands 24. Table rows 36px. **Radius**: 10 cards, 6 controls, 4 bars/chips. **Shadows**: none on cards (hairline borders); popovers/drawers only (`--ui-shadow-pop`). **Width**: content max 1180px, sidebar 208px, full-width below 1024px with a top bar + slide-in nav.

---

## 5. Components (all in `src/app/admin/_ui/`)

| Component | File | Anatomy / contract |
|---|---|---|
| `AdminShell` | `AdminShell.tsx` | Sidebar nav grouped **Grow** (Analytics, Funnel, Referrals, Codes) · **Users** (Users, Retention, Feedback) · **Money** (Revenue) · **Tools** (Email Ops, Changelog, Blog); theme toggle + log out at the bottom; < lg: top bar + left Drawer. Skip link. Drawn by `admin/layout.tsx` only for a valid cookie. |
| `Page`, `PageHeader`, `Overview` | `Page.tsx` | Header = title · one-line `meta` · `actions` (RangeControl + ≤ 1 button). `Overview` = KPI row then Do this band. |
| `RangeControl` | `RangeControl.tsx` | Segmented links writing `?range=` (keeps other params); optional custom From/To popover writing `?start=&end=` (Chicago, end exclusive). Short labels: 7d · 30d · 90d · 12m · All. |
| `KpiTile`, `KpiRow` | `KpiTile.tsx` | label ⓘ → value (28px) + fluid sparkline → Delta + one-line foot. `href` makes it a link; `attention` gives a warn border; `pending` = "— / Coming soon" placeholder for data not wired yet. Row: 2 cols on phones, 4 on desktop. |
| `Delta` | `Delta.tsx` | ↑/↓ + unsigned value + muted "vs …". `good: up/down/neutral`; grey when `base < SMALL_N` or 0; sr-only "up/down". Formats int · pct · pts · money. |
| `ActionList`, `doThis()` | `ActionList.tsx` | "Do this" band. `doThis(...rules)` drops falsy rules, sorts bad → warn → good → info, keeps 3. Each row: tone dot · imperative text · metric chip · → link. Empty state says what's true ("Nothing needs you: …"). |
| `Card`, `Section`, `Details`, `Grid`, `Stack` | `Card.tsx` | Section = title + ⓘ + aside, body, optional collapsed `details`. No subtitles. Details = native `<details>` (keyboard + SR for free). |
| `DataTable`, `CellStack` | `DataTable.tsx` | Client options: `onRowClick`, `selection` (checkbox column + select-all); a click on a control inside a row never clicks the row. Rows arrive pre-rendered (`cells`) with plain `sort` values, so server pages can build them. Sortable headers (`aria-sort`), sticky header in a capped scroll box, numeric right-aligned tabular, `hideBelow` for phones, `limit` + "Show all", `muted` rows, row with `detail` → Drawer (click/Enter). |
| `Drawer`, `Fields` | `Drawer.tsx` | Right (detail) or left (nav) modal panel: Esc, focus trap, focus return, scroll lock. `Fields` = label/value list for drawer bodies. |
| `Tooltip`, `InfoTip` | `Tooltip.tsx` | Hover/focus/tap; Esc closes; flips to stay on screen. InfoTip = the ⓘ button. |
| `Pill`, `SourceBadge`, `Swatch` | `Badge.tsx` | Pill tones neutral/good/bad/warn/accent. SourceBadge = channel dot + name in ink; Unknown bucket neutral. `sourceColor()` for charts. |
| `EmptyState` | `EmptyState.tsx` | One line of truth, optional one-line hint, ≤ 1 action. |
| `Skeleton`, `KpiSkeleton`, `TableSkeleton`, `PageSkeleton` | `Skeleton.tsx` | Shaped like the real layout; `admin/loading.tsx` uses PageSkeleton. Respects reduced motion. |
| `Button`, `ButtonLink` | `Button.tsx` | primary (ink) · secondary · ghost · danger. Anything that sends/publishes/deletes = danger + confirm. |
| `Notice` | `Notice.tsx` | One-line data-problem banner with icon; extra text behind "More". |
| `Segmented` | `Segmented.tsx` | In-page radio group (arrow keys). For the page period use RangeControl. |
| `Sparkline` | `charts/Sparkline.tsx` | No axes; accent line + 10% wash, optional dashed prev, dotted unfinished tail, end dot. `fluid` stretches with crisp strokes. |
| `TrendChart` | `charts/TrendChart.tsx` | The one time chart: line/area/step and stacked bars on **one** y-axis; legend only for 2+ series; hover/keyboard crosshair (band for bars) with a tooltip of every series; `partialLast`; `markers` (release ticks); `kind: "tooltip"` series; colour `"unknown"` (hollow grey); whole-number ticks for counts. Bars ≤ 24px, 4px rounded tops, 2px gaps. |
| `BarList` | `charts/BarList.tsx` | Ranked rows, label on the bar, value + secondary right; `limit` + Show all. For sources, pages, connectors, inviters. |
| `FunnelChart` | `charts/FunnelChart.tsx` | Step · ghost (prev) + solid bar · people · "from prev" (% or "3 of 7"); biggest absolute drop flagged; `pending` steps dashed ("not live yet"); `side` rows below a dashed rule, measured against `of`; `drop` / `flagFrom` choose the flagged drop. |
| `CohortGrid` | `charts/CohortGrid.tsx` | Rows = cohorts with size column; cells `{kept, of, incomplete}` or null; weighted average row from complete cells; small cohorts show counts. |
| `ConfirmButton` | `Confirm.tsx` | The one confirm. Two-step: button → one-line question + [confirm] [Cancel], focus on Cancel, Esc cancels. `phrase` = type-to-confirm (real sends). Every send/publish/delete/overwrite uses it. |
| `Field`, `Input`, `Select`, `Textarea` | `Field.tsx` | One control look (no per-field focus overrides). `size="sm"` = 28px toolbar. Field = label (+ ⓘ, required star, right aside). |
| `Popover` | `Popover.tsx` | Button + small panel (More filters, custom range). Outside click / Esc closes. |
| `Step`, `StatusLine` | `Card.tsx`, `StatusLine.tsx` | Numbered step card for tool flows (Email Ops); one-line live result of the last action. |
| `Chip`, `DotLabel`, `Approx` | `Chip.tsx`, `Badge.tsx`, `Approx.tsx` | Filter toggle (aria-pressed); category name + colour dot; "≈" for inferred values. |
| `Timeline`, `DayStrip`, `HourStrip`, `SplitBar` | `Timeline.tsx`, `charts/` | Milestones (done / missed / pending); per-day and per-hour activity strips; one bar split into parts with a counted legend. |
| `NotConnected`, `LoadError` | `EmptyState.tsx` | The one "source isn't connected" card (site / app / stripe) and the one read-failed card. |
| formatters | `format.ts` | `fmtInt`, `fmtCompact` (1.2k), `fmtMoney` (cents), `fmtMoneyCompact`, `fmtPct` (ratio), `fmtOf`, `fmtSigned`, `fmtDuration`, `fmtDate`, `fmtDateTime`, `fmtDayKey`, `fmtAgo`, `count()`, `SMALL_N`. |

Chart library: **none added.** `package.json` has no chart lib; the admin's datasets are tiny (≤ 365 points); hand-rolled SVG keeps tiles/lists server-rendered (zero JS), follows the mark spec exactly, and costs ~10 KB of client JS for TrendChart instead of ~100 KB for recharts. Revisit only if a tab needs zoom/brush.

---

## 6. Formatting rules

- Tiles: compact (`1.2k`, `$12.9k` from $10k). Tables/tooltips: full (`1,284`, `$1,284.50` when cents matter).
- Money in cents in data; MRR whole dollars; per-transaction exact.
- % from ratios; 1 decimal under 10%; always "n of m" when the base < 10.
- Deltas: arrow + unsigned value; "pts" for differences of rates.
- Missing = "—". Dates in Chicago: "Dec 2", "Dec 2, 3:14 PM", relative ("2h ago") for freshness only.
- Singular/plural via `count(n, "word")`.

---

## 7. Page recipe (for per-tab builders)

```tsx
// page.tsx (server): keep the auth check exactly as is
if (!token || !isValidAdminToken(token)) return <LoginForm />;
const data = await fetchXData(range);
return (
  <Page>
    <PageHeader title="X" meta={`Updated ${fmtAgo(data.generatedAt)}`} actions={<RangeControl options={…} value={range} />} />
    <XView data={data} />
  </Page>
);

// XView.tsx (server unless it needs state): copy revenue/RevenueView.tsx
const actions = doThis(rule1 && {…}, rule2 && {…});
<Overview kpis={<KpiRow>{4 × KpiTile}</KpiRow>} actions={<ActionList items={actions} />} />
<Stack>
  <Grid>{1–2 × Section + TrendChart / BarList / FunnelChart}</Grid>
  <Section id="…" title="…" aside="count" flush details={…}><DataTable … /></Section>
</Stack>
```

- Remove `<AdminNav current=…>` (now a no-op; the shell owns nav), the `<main className="min-h-screen bg-gray-50" …>` wrapper and inline `fontFamily` styles.
- No new colours: use `ui-*` tokens. No `font-[family-name:var(--font-playfair)]` in tabs.
- Server → client props must be plain data (DataTable cells are ReactNodes, which is fine; functions are not).
- Write actions keep their current guards; any send/publish/delete gets `variant="danger"` and a confirm.
- Add `export const metadata = { title: "X" }` for the tab title.
- Every Do-this rule needs: a condition on real data, an imperative ≤ 12 words naming the person/thing, the triggering number, and a link to where you act.

---

## 8. Data slots (some landed on `cole/attribution-v2`, one still coming)

Status as of Dec 2: the attribution branch (local, not merged yet) provides the first two rows. Build on its shapes after merging; until a slot has data, render it `pending` ("— / Coming soon", or a dashed funnel step) so the layout doesn't move.

| Slot | Status | Where it plugs in | Shape |
|---|---|---|---|
| **Per-source attribution incl. Unknown** | on attribution-v2: `classifySource()` → `{channel, detail, paid, via}`; Analytics `summary.untrackedBreakdown` `{reason, count}[]`, `accountsJoinedToVisits`; Funnel/creatives `unknownBreakdown`; Users + Growth use the same model | Analytics sources BarList + "Accounts by source"; Funnel by-source + creatives; Users roster Source column + drawer; Growth; Referrals | channel key → `SourceBadge`; the **unknown** account bucket is always shown last with `UNKNOWN_LABEL`, and its `untrackedBreakdown` goes in the row's tooltip/drawer ("invite code 3 · phone app 5 · …") |
| **Engaged time / bounce** | on attribution-v2: `DashboardData.engagement: EngagementData` (`sessionsWithTiming, medianEngagedSec, avgEngagedSec, bounces, bounceRate, pages[], outbound[]`), tracked from 2026-12 | Analytics KPI 4 "Engaged time" (median, `fmtDuration`; foot "41% bounce"; ⓘ "Only sessions since Dec 2026 that sent timing; n = sessionsWithTiming"); pages + outbound clicks in Details | below ~30 timed sessions show `pending`-style muted value with "n = 12" |
| **`user_activation_v1`** (app view) | coming | Funnel steps (Tour finished/skipped, First action, First AI connected, Back D1, Back D7); Users drawer + roster columns; Retention KPIs (D1, D7) and cohort columns | per user: `signed_up_at, source, tour_status (completed/skipped/none), tour_at, first_action, first_action_at, first_ai (name), first_ai_at, back_d1 bool, back_d7 bool` |
| **`user_activation_v1`** (app view) | Funnel steps (Tour finished/skipped, First action, First AI connected, Back D1, Back D7); Users drawer + roster columns; Retention KPIs (D1, D7) and cohort columns | per user: `signed_up_at, source, tour_status (completed/skipped/none), tour_at, first_action, first_action_at, first_ai (name), first_ai_at, back_d1 bool, back_d7 bool` |

---

## 9. Per-tab blueprints

Each: the job → 4 tiles → Do this rules → charts → table(s) → Details → delete. "pending" = data slot from §8.

### 9.1 Analytics — *is traffic turning into accounts, and from where?*
Data: `analytics/data.ts` `DashboardData` (summary, trafficSources, signupsOverTime daily, campaigns, content, CTA, sections, scroll, referrals, marketing*). After merging attribution-v2: one source model, `engagement`, `untrackedBreakdown`, no waitlist leftovers, and its own plain-markup **Engagement card** (rebuild it as KPI 4 + a Details block; don't keep the card). No previous period yet: the builder adds a prev-window pass in `resolveWindow` callers (data change; coordinate with whoever owns `data.ts`).
- **Tiles**: Visitors (Δ prev, spark visitors/day) · Accounts (realSignups, Δ prev, spark signups/day) · Visit → account (pts Δ; "n of m" foot) · Engaged time (median from `engagement`; foot bounce %; pending until enough timed sessions).
- **Do this**: source with ≥ 30 visitors and 0 accounts → "X sent 64 visitors, 0 accounts: check that link's landing" [64 → 0] · Unknown > 40% of accounts → "Tag your links: 46% of accounts have no source" · visitors −30% vs prev (prev ≥ 100) → "Traffic fell 34%: post or ship something" · best source ≥ 2× average conversion with ≥ 3 accounts → "Double down on Reddit: 6.2% convert" · CTA clickers ≥ 3× accounts → "31 pressed Start but didn't sign up: test signup".
- **Charts**: Accounts per day stacked by source (bars, Unknown grey) · Visitors per day (area + dashed previous period). Two charts, never one dual-axis.
- **Tables**: Sources BarList (visitors · accounts · conv., Unknown row; **pending** engaged/bounce columns) → Show all.
- **Details**: Campaigns · Content/creatives · CTA performance · Section engagement + scroll depth · Top pages by engaged time + outbound clicks (`engagement.pages`, `.outbound`) · Referral performance · Marketing debug + unmatched signups.
- **Delete**: Feature Cards card (attribution-v2 marks it REMOVE: `feature_card_click` is never fired), tracking-note banner (→ ⓘ on Accounts), ImportNote, row-2 KPIs (CTA clickers, phone→laptop emails, invite accounts, sessions → Details/Funnel), "Funnel tab →" card, Conversion Funnel (Funnel owns it), "What this means", "Recommended actions", "How to read this", every paragraph at page.tsx 975–1075, survey/waitlist leftovers.

```
┌ Analytics ───────────────────────── [7d|30d|All|Custom] ┐
│ [Visitors 1.2k ↑18%] [Accounts 44 ↑6] [Visit→acct 3.4%] [Engaged —] │
│ Do this ● X sent 64 visitors, 0 accounts [64→0] ● Tag links [46%] … │
│ ┌ Accounts per day by source ──┐ ┌ Visitors per day ─────────┐ │
│ │ ▇▅▇ stacked bars, legend     │ │ ╱╲╱ area + -- prev period │ │
│ └──────────────────────────────┘ └───────────────────────────┘ │
│ ┌ Sources ───────────────── visitors · accounts · conv ┐       │
│ │ ● X ███████████ 412 19 4.6% … ● Unknown ███ 233 14  │       │
│ └ Show all 8 ─────────────────────────────────────────┘       │
│ ▸ Details: campaigns · content · CTAs · engagement · debug     │
└────────────────────────────────────────────────────────────────┘
```

### 9.2 Funnel — *where do people fall out between ad and paid?*
Data: `funnel/data.ts` `FunnelData` (site phone/laptop steps, app steps incl. tour + AI connected, creatives, recent, bySource). Range `?range=7d|30d|all`, `?internal=1`. After attribution-v2: shared source model, untagged keys line up with Analytics, `unknown` (not `direct`) for accounts with no site visit, creatives API includes `unknownBreakdown`.
- **Tiles**: Visitors · Accounts (foot visit → account %) · Activated (AI connected, "n of m") · Paying (% of accounts).
- **Do this**: biggest absolute drop → "Fix Tour → first AI: lost 13 people" [−13] · ≥ 3 accounts > 24h old with no AI → "Nudge 5 new accounts with no AI connected" [5 of 11] → Users filtered · creative with ≥ 50 visitors, 0 accounts → "Rework creative 'brain-v2': 80 visits, 0 accounts" · paywall views > 0 and checkouts 0 → "Paywall seen 9×, no checkout: check pricing copy".
- **Charts**: one FunnelChart: Visitors → Pressed Start → Account → Tour finished → First AI connected → Back D1 (**pending**) → Back D7 (**pending**) → Paying; side rows Saw paywall / Started checkout. Section aside: Segmented All · Phone · Laptop (replaces the three cards).
- **Tables**: By creative (DataTable: visitors, starts, accounts, visit→acct, activated, paid); Latest accounts (row → drawer with furthest step, source, creative; **pending** activation timeline).
- **Details**: phone→laptop handoff steps, untagged accounts, tracking start dates.
- **Delete**: subtitle paragraph, footnote, separate phone/laptop/app cards.

```
┌ Funnel ──────────────────────────────── [7d|30d|All] [Team ☐] ┐
│ [Visitors 840] [Accounts 44 5.2%] [Activated 9 of 44] [Paying 3] │
│ Do this ● Fix Tour→AI: lost 13 [−13] ● Nudge 5 with no AI [5/11] │
│ ┌ Funnel ───────────────────────── (All|Phone|Laptop) ┐        │
│ │ Visitors        ████████████████████ 840            │        │
│ │ Account         ██░░░░░░░░░░░░░░░░░░  44   5.2%     │        │
│ │ Tour finished   █▓░                    31   70% ▼13  │        │
│ │ First AI        ▌░                      9   29%      │        │
│ │ Back day 7      ┄┄┄┄ pending            —   soon     │        │
│ └─────────────────────────────────────────────────────┘        │
│ ┌ By creative (table) ┐ ┌ Latest accounts (row→drawer) ┐        │
└────────────────────────────────────────────────────────────────┘
```

### 9.3 Growth — *who on the old waitlist should we invite next?*
**Retired (2026-12):** no applications anymore. The tab is gone; `/admin/growth` redirects to the Users roster's Waitlist view. Kept below for history.

Data: `growth/data.ts` (site `waitlist` only, no range): users with refs, source (shared source model after attribution-v2, so render with `SourceBadge`), alpha status/applied/notes, leaderboard. The waitlist is closed, so this is a candidate list, not a growth dashboard.
- **Tiles**: Waitlist (total) · Applied for alpha · Invited · Waiting (applied, not invited; attention if > 0).
- **Do this**: applicants waiting > 7 days → "Invite 6 applicants waiting over a week" [6] · referrers with ≥ 3 refs not invited → "Invite your top referrers: 4 with 3+ refs" · nothing → "Nothing waiting".
- **Charts**: none needed; optional signups/week from `createdAt` in Details.
- **Tables**: Candidates DataTable (name/email, applied, refs, source, status, notes; row → drawer with "why" answers). Filters move into a toolbar row (search + Segmented status + "More filters" popover); selection bar keeps Copy / Export CSV / Email selected →.
- **Details**: Referral leaderboard.
- **Delete**: leaderboard intro, help text, setup notes (→ Notice). **Open question**: fold into Users (roster already has a Waitlist view) + Referrals and retire the tab.

```
┌ Growth (waitlist) ─────────────────────────────────────────────┐
│ [Waitlist 312] [Applied 41] [Invited 22] [Waiting 19 ⚠]        │
│ Do this ● Invite 6 applicants waiting > 1 week [6]             │
│ [search……] (All|Applied|Invited)  More filters ▾   3 selected: Copy · CSV · Email → │
│ ┌ Candidates (sortable, row → drawer with their answers) ─────┐│
│ ▸ Details: referral leaderboard                                 │
└────────────────────────────────────────────────────────────────┘
```

### 9.4 Referrals — *are people bringing friends, and is any code broken?*
Data: `referrals/data.ts` (all time): counts, inviterRows, joins (dated), codes, unclaimed.
- **Tiles**: Friends joined (Δ prev 30d computed from `joins[].at`) · People who invited (foot: links made) · Joined with a code (promo + trial) · Codes that didn't apply (`unclaimed.length`, attention if > 0).
- **Do this**: unclaimed > 0 → "Fix 2 signups whose invite code didn't apply" [2] → #unclaimed · inviter with ≤ 2 uses left → "Give Maya more invites: 8 of 10 used" · promo code at cap → "FRIENDWEEK is full (50/50): raise the cap or retire it".
- **Charts**: Joins per week stacked friend / promo / trial (from `joins`); BarList top inviters.
- **Tables**: Everyone who joined (DataTable, kind pill, row → drawer: code, what it gave, inviter); Shared codes (uses / cap, on/off).
- **Details**: unclaimed list when 0 (shown as a Section when > 0).
- **Delete**: the 4 intro paragraphs (→ ⓘ), 5th tile.

```
┌ Referrals ─────────────────────────────────────── [30d|90d|All] ┐
│ [Friends joined 14 ↑5] [Inviters 9] [With a code 21] [Didn't apply 2 ⚠] │
│ Do this ● Fix 2 codes that didn't apply [2] ● Give Maya invites [8/10] │
│ ┌ Joins per week (friend/promo/trial) ┐ ┌ Top inviters (BarList) ┐ │
│ ┌ Everyone who joined (table → drawer) ───────────────────────┐   │
│ ┌ Shared codes ┐  ▸ Details                                       │
└──────────────────────────────────────────────────────────────────┘
```

### 9.5 Users — *who is using xyra, who's slipping, who needs a nudge?*
Data: `users/data.ts` (merged from `cole/users-overview`; attribution-v2 switches `source` to the shared model, so Source = `SourceBadge`, unknown bucket included): `overview` (paying, active7 + **active7Prev**, activated, modes, weekly[8], needs-attention counts), roster `users[]` (status, plan, mode, agents, memories, source).
- **Tiles** (Cole's Overview, kept): Paying (foot "5 used it this week · 2 quiet 8d+") · Active this week (Δ vs active7Prev, spark weekly totals) · Use xyra via an AI (% of active, "n of m") · Activated ("n of m").
- **Do this** (Cole's "Needs attention", kept as rules): payingQuiet → "Check in with 2 paying users quiet 8+ days" · checkoutUnfinished → "3 started checkout but didn't finish" · newStuck → "Nudge 4 new this week who haven't made anything" · trial ending ≤ 3 days. Each links to the roster filtered to that segment (existing behaviour).
- **Charts**: Weekly actives stacked app / AI / both (8 weeks), signups in tooltip.
- **Tables**: Roster DataTable (person, status, plan, uses via, last active, days/30, memories, signed up; Segmented Accounts / Waitlist; status pills → filter chips; team toggle) row → drawer: plan, source (**pending** attribution), agents, memory meter, activation timeline (**pending** `user_activation_v1`). Keep Copy / CSV / Email these / Save as group (POST, unchanged).
- **Details**: "How people use xyra" mode bars + outside-AI chips; definitions of statuses.
- **Delete**: the 5-line footer (→ ⓘ on Team toggle), the Funnel card (Funnel tab owns it), unused `StatCard`, subtitle sentence.

```
┌ Users ──────────────────────────────────────────────────────────┐
│ [Paying 8] [Active this wk 19 ↑4] [Via an AI 63%] [Activated 31 of 44] │
│ Do this ● 2 paying quiet 8d+ ● 3 unfinished checkouts ● 4 new stuck │
│ ┌ Weekly actives (app / AI / both, 8 wks) ───────────────────────┐ │
│ ┌ Roster (Accounts 44 | Waitlist 312) [active][cooling]… [search] ┐ │
│ │ Maya Chen  active  paying  both  2h  18/30  214  Nov 28   ›    │ │
│ └ row → drawer: plan · source · AIs · memories · activation ─────┘ │
│ ▸ Details: how people use xyra                                    │
└──────────────────────────────────────────────────────────────────┘
```

### 9.6 Retention — *do new people come back, and what predicts it?*
Data: `retention/data.ts` + `metrics.ts` (client): per-user `activeDays`, `hours72`, milestones; derived first72, predictors, cohorts, ladder. Note for builders: it ignores `app_opened` and AI (agent) activity, so AI-only users look gone; the activation view should fix this.
- **Tiles**: Back on day 2 (% of matured, "n of m") → **pending** exact D1 · Back in week 2 (≈ D7; **pending** exact D7) · Median time to first memory · In first 72h now (count, foot "3 haven't added anything").
- **Do this**: people in first 72h with no dump → "Nudge 3 new people who haven't added anything" · latest full cohort's week-2 ≥ 15 pts under average (cohort ≥ 8) → "Nov 24 cohort is 18 pts under: ask why" · strongest predictor (lift ≥ 2×, both groups ≥ 5) → "Get people to set a reminder: 2.4× more stay".
- **Charts**: CohortGrid (week or month cohorts × Day 2 · Day 3 · Days 4–7 · Wk 2 · Wk 3 · Wk 4 · Wk 5–8; Segmented week/month in aside).
- **Tables**: 72-hour tracker (DataTable; hour strip in a cell; row → drawer with milestones).
- **Details**: first-72h checkpoints + 6-hour histogram; predictors table; value ladder + compounding chart.
- **Delete**: value-ladder intro and the hard-coded "validated / unproven" badges (opinions, not data), "How to read it", the footer, every caveat paragraph (→ ⓘ).

```
┌ Retention ─────────────────────── [All|90d|60d|30d|Custom] [Team ☐] ┐
│ [Back day 2 41%] [Back wk 2 28%] [First memory 6m] [In 72h now 7]   │
│ Do this ● Nudge 3 who haven't added anything ● Reminders: 2.4× stay │
│ ┌ Cohorts ─────────────────────────────── (Week|Month) ┐            │
│ │ Cohort  People  D2   D3   D4-7  W2   W3   W4   W5-8  │            │
│ │ Average   50    ▓58% ▓44% ▒38% …                     │            │
│ │ Nov 24    11    ▓45% ▒36%* (blank)                    │            │
│ └───────────────────────────────────────────────────────┘           │
│ ┌ 72-hour tracker (table → drawer) ┐  ▸ Details: checkpoints · predictors · ladder │
└────────────────────────────────────────────────────────────────────┘
```

### 9.7 Revenue — *is MRR growing and is any payment in trouble?* **(built: reference)**
Data: `revenue/data.ts` (Stripe, read-only), plus a 6-line addition `prevWindow` totals for the period delta.
- **Tiles**: MRR (Δ since window start, spark, foot ARR) · Paying (Δ net new subs, foot trialing/free) · Revenue (net kept, Δ vs prev window, cumulative spark) · Net new MRR (foot "+$32 new · −$8 lost", attention if negative).
- **Do this**: past-due → "Fix devon's card before Stripe gives up" [$8/mo] · failed charges (when none past-due) · canceling → "Ask noor why they're canceling" [−$8/mo] · trial ending ≤ 7d → "Nudge 1 trial ending this week" [ends Dec 6] · churned in window · new subs → "Thank the 4 new subscribers" [+$32].
- **Charts**: MRR (step) · Revenue by month (net + fees/refunds stacked, current month faded).
- **Tables**: Subscriptions (state-sorted: past due → canceling → trial → paying → free → ended; row → drawer) · Payments (row → drawer).
- **Details**: All-time totals + ARPU (under Payments) · "How these numbers are counted".
- **Deleted**: subtitle, chart captions (→ ⓘ), the second row of 4 tiles (→ foot text/details), timestamp line (→ header meta).

```
┌ Revenue ────────────────────────────── Live from Stripe · 2m  [30d|90d|12m|All] ┐
│ [MRR $64 ↑$24 ╱╲] [Paying 8 ↑3] [Revenue $60 ↑$22 ╱] [Net new MRR +$24]        │
│ Do this ● Fix devon's card [$8/mo] › ● Ask noor why [−$8/mo] › ● Nudge 1 trial › │
│ ┌ MRR (step) ──────────────┐ ┌ Revenue by month (net + fees) ┐                  │
│ ┌ Subscriptions (state-sorted table → drawer) ─────────────────┐               │
│ ┌ Payments (table → drawer)  ▸ All-time totals ────────────────┐               │
│ ▸ How these numbers are counted                                                 │
└─────────────────────────────────────────────────────────────────────────────────┘
```

### 9.8 Email Ops — *send the right email to the right people, safely.* (a tool, not a dashboard)
Data: env flags, last 8 `email_campaign_runs`, groups, templates. Danger: **Send** (real bulk email), **Send test** (real email to internal inboxes), AI draft, save/reset draft, image upload, group delete.
- **Tiles** (status, 3): Picked (N people, link "Load a group") · Last send (subject · N people · date) · Sending (On / Off pill; off = kill switch).
- **Do this**: no recipients → "Pick people on Users, or load a group" · draft missing fields → "Fill 2 missing fields: CTA link, image" · edited since last check → "Check recipients again before sending".
- **Layout**: two columns: left = steps 1 Who · 2 Write · 3 Check (stepper with done ticks); right = sticky preview (Laptop/Phone, HTML/Text) with **4 Send** at its foot. Send = `danger` + type-to-confirm (keep the server guards exactly); Send test = secondary labelled "Send test to 2 team inboxes".
- **Details**: past sends (DataTable), campaign key, AI draft prompt, image tools.
- **Delete**: all instruction paragraphs (→ empty states + ⓘ), the "where drafts are saved" note.
- Recipient groups (`/admin/growth/email/groups`): Groups DataTable (name, members, last used) row → drawer editor; Delete = danger + confirm; member ✕ asks for confirm too.

```
┌ Email Ops ──────────────────────────────────────── Manage groups ┐
│ [Picked 12] [Last send "Week 3" · 31 · Nov 28] [Sending: On]      │
│ Do this ● Fill 2 missing fields ● Check recipients again           │
│ ┌ 1 Who ✓ ─────────┐   ┌ Preview (Laptop|Phone · HTML|Text) ───┐  │
│ ┌ 2 Write ─────────┐   │  From · Subject · preheader            │  │
│ │ template · fields │   │  [ rendered email ]                    │  │
│ ┌ 3 Check ─────────┐   ├ 4 Send: [Send test → 2 inboxes]        │  │
│                         │  Type SEND NEWSLETTER [____] [Send 12]│  │
│ ▸ Details: past sends · campaign key · AI draft                    │
└──────────────────────────────────────────────────────────────────┘
```

### 9.9 Feedback — *who is waiting on us, and what do people want?*
Data: `feedback/data.ts` (all time): tickets (status, lastSender, replyCount), connector/reminder demand, requests, ideas. Read-only.
- **Tiles**: Waiting on us (tickets where tester replied last; attention) · Open tickets · New this week (from `createdAt`, Δ prev week) · Most wanted connector (label, foot hearts).
- **Do this**: waiting > 0 → "Reply to 3 testers waiting on you" [3] · open bugs > 7 days → "Close or triage 2 bugs older than a week" · connector ≥ 5 hearts → "Notion is the most wanted connector (12)".
- **Charts**: BarList connector demand · BarList reminder types.
- **Tables**: Tickets (waiting first, then open, then the rest muted; type pill; row → drawer with the full message, context, version, replies).
- **Details**: requested-but-unlisted connectors, reminder ideas, resolved/won't-fix tickets.
- **Delete**: subtitle, five-tile row.

```
┌ Feedback ───────────────────────────────────────────────────┐
│ [Waiting on us 3 ⚠] [Open 7] [New this wk 4 ↑2] [Wanted: Notion 12] │
│ Do this ● Reply to 3 testers waiting ● Triage 2 old bugs        │
│ ┌ Tickets (waiting first; row → drawer) ─────────────────────┐ │
│ ┌ Connector wishlist (BarList) ┐ ┌ Reminder wishlist (BarList) ┐ │
│ ▸ Details: requests · ideas · resolved                          │
└────────────────────────────────────────────────────────────────┘
```

### 9.10 Changelog — *what shipped, and did it move anything?*
Data: `changelog/data.ts`: ship events (365d) with AI summaries, 60-day daily series (active, signups, messages), per-release 7d before/after, pending phone commits. Writes: save edit, (re)summarize (AI; **must confirm when overwriting a hand edit**), write missing summaries.
- **Tiles**: Releases (7d, Δ prev 7d) · Active people/day (7d avg, Δ prev 7d, spark 60d) · Last phone build (days ago; attention > 14d) · Phone changes waiting.
- **Do this**: waiting ≥ 5 or last build > 14d → "Ship a phone build: 9 changes waiting" · active −20% in the 7d after a release (≥ 10/day before) → "Active fell 24% after Nov 27 web release: check it" · missing summaries → "Write 3 missing release notes" (links to the button; never auto-runs).
- **Charts**: TrendChart active/day (line) with release markers (builder adds a `markers` prop: thin ticks + tooltip); signups/day as its own small bar chart.
- **Tables**: Release feed by day (cards: kind pill, headline, items grouped New / Fixed / Under the hood, before → after Delta chips). Kind filter = Segmented.
- **Details**: commits per release, waiting-for-phone list.
- **Delete**: chart caption paragraph, list intros.

```
┌ Changelog ───────────────────────────────── (All|Web|Phone|Functions|DB) ┐
│ [Releases 7d 6 ↑2] [Active/day 21 ↓3] [Phone build 16d ⚠] [Waiting 9]  │
│ Do this ● Ship a phone build: 9 waiting ● Active fell 24% after Nov 27  │
│ ┌ Active per day ── release ticks ┐ ┌ Signups per day ┐                 │
│ Dec 1 ── active 19 → 23 ↑ · signups 1.4 → 2.1 ↑                          │
│ ┌ web · 3:14 PM · "Faster brain search" New… Fixed… [Edit] [Rewrite…] ┐ │
│ ▸ Details: commits · waiting for phone build                               │
└──────────────────────────────────────────────────────────────────────────┘
```

### 9.11 Blog — *keep publishing, see what gets read.* (a tool)
Data: `blog/data.ts`: posts with lifetime views. Writes: save, publish/unpublish (live immediately), delete, AI drafts (writes rows), suggest topics.
- **Tiles**: Published · Drafts (foot oldest draft age) · Views (lifetime; ⓘ says so) · Last post (days ago).
- **Do this**: no post in 30 days → "Publish something: last post 34 days ago" · drafts older than 7 days → "Publish or discard 3 stale drafts" · published ≥ 14 days with < 10 views → "Promote 'X': 4 views in 3 weeks".
- **Charts**: BarList top posts by views.
- **Tables**: Posts (title/slug, status pill, views, updated; row → editor). "New post" = the one primary button in the header (opens the existing chooser: AI or write).
- **Danger**: Publish asks to confirm; **Discard in the AI queue must confirm** (today it hard-deletes in one click); Delete keeps its two-step confirm.
- **Details**: AI drafting queue.
- **Delete**: subtitle, "Nothing publishes automatically" note (→ the button label says "Save as draft").

```
┌ Blog ─────────────────────────────────────────────── [+ New post] ┐
│ [Published 12] [Drafts 3 · oldest 9d] [Views 2.4k] [Last post 34d ⚠] │
│ Do this ● Publish something: last post 34d ago ● 3 stale drafts      │
│ ┌ Posts (table → editor) ───────────────┐ ┌ Top posts (BarList) ┐   │
│ ▸ Details: AI drafts queue                                           │
└────────────────────────────────────────────────────────────────────┘
```

---

## 10. Accessibility checklist

- Focus ring: 2px accent outline on every interactive element (`:focus-visible`).
- Disclosures are native `<details>`; Segmented is a radiogroup with arrow keys; sortable headers are buttons with `aria-sort`; table rows with drawers are focusable (Enter/Space).
- Drawers: `role="dialog"`, `aria-modal`, labelled, Esc closes, focus trapped and restored.
- Charts: `role="img"` + label, keyboard crosshair (←/→), legend for 2+ series, values in tooltips and tables; never colour alone (status pills have words, deltas have arrows + sr-only words).
- Text contrast ≥ 4.5:1 for all text tokens in both themes; reduced motion disables skeleton shimmer.
- Phones (390px): tiles 2-up, sidebar becomes a top bar + drawer, tables scroll inside their box and hide low-priority columns (`hideBelow`).
