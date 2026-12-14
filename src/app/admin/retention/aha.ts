// Memory math for the Retention tab (Alex's questions, 2026-12-14): the "aha
// number", how fast brains fill, 30-day retention per signup week, and which
// surface people use (their AI, the phone app, the web app). Pure and
// self-contained (type-only imports), so tests/adminAha.test.mjs runs it in
// node:test.
//
// Clock: like metrics.ts, every person's day 0 is the first 24h after THEIR
// signup. "Days 8–30" in the labels = day offsets 7–29 here.
//
// A memory is counted the way the free plan counts it (app migration
// 20261120000000_memory_meter.sql): 1 per fact, 1 per board row, 1 per 280
// characters of a note, from any source (typed, their AI, a connector sync).
// Unlike the meter, which counts what is kept NOW, this counts what was
// WRITTEN and when, so deleting things later doesn't erase the history.

/** What these functions read from a RetentionUser (metrics.ts). */
export type MemUser = {
  signedUpAt: string;
  ageHours: number;
  /** Day-of-life offsets with any activity (made something, opened the app, their AI used the brain). */
  activeDays: number[];
  /** Day-of-life offset of every memory written, one entry per memory, ascending. */
  memDays: number[];
  /** Distinct days in the last 30 (calendar, up to the snapshot) they used each surface. */
  surface30: Surface30;
};

export type Surface30 = {
  /** Their outside AI (Claude, ChatGPT…) wrote to or read their brain over MCP. */
  ai: number;
  /** Opened the xyra phone app. */
  phone: number;
  /** Opened xyra on the web (app.xyra.dev). */
  web: number;
  /** Typed something into xyra themselves (chat, brain dump, reminder, memory, note); device unknown. */
  hand: number;
};

export type Share = { kept: number; of: number };

const DAY_H = 24;
const ageDays = (u: MemUser) => u.ageHours / DAY_H;

export function median(vals: number[]): number | null {
  if (vals.length === 0) return null;
  const s = [...vals].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const activeIn = (u: MemUser, from: number, to: number) => u.activeDays.some((d) => d >= from && d < to);

/** Memories written in their first 7 days (days 0–6). */
export const firstWeekMemories = (u: MemUser) => u.memDays.filter((d) => d < 7).length;

/** Still around: used xyra at any point on days 8–30 after signing up (offsets 7–29). */
export const stayedDays8to30 = (u: MemUser) => activeIn(u, 7, 30);

// ── (a) The aha number ──────────────────────────────────────────────────────

export const AHA_BUCKETS: { key: string; label: string; min: number; max: number }[] = [
  { key: "0", label: "0 memories", min: 0, max: 0 },
  { key: "1", label: "1–9", min: 1, max: 9 },
  { key: "10", label: "10–24", min: 10, max: 24 },
  { key: "25", label: "25–49", min: 25, max: 49 },
  { key: "50", label: "50–99", min: 50, max: 99 },
  { key: "100", label: "100 or more", min: 100, max: Infinity },
];

/** People must be this old (days) to be judged. */
export const AHA_MIN_AGE = 14;
/** A bucket needs this many people before its rate is trusted. */
export const AHA_MIN_N = 5;
/** The smallest jump (share points, 0–1) that counts as the aha. */
export const AHA_MIN_JUMP = 0.15;

export type AhaRow = { key: string; label: string; min: number; n: number; kept: number; rate: number | null; small: boolean };
export type Aha = {
  /** People 14+ days old. */
  eligible: number;
  /** Of them, still around on days 8–30. */
  kept: number;
  rows: AhaRow[];
  /** The bucket where staying jumps most (vs the one below), if the jump is big enough. */
  aha: { min: number; label: string; rate: number; below: number; jump: number } | null;
  /** People 14–30 days old haven't had all of days 8–30 yet, so their rate reads a little low. */
  partial: number;
};

/**
 * People 14+ days old, bucketed by memories written in their first 7 days,
 * with the share still using xyra on days 8–30. The aha number = the bottom
 * of the bucket with the biggest jump in that share over the bucket below it
 * (both with 5+ people, a jump of 15+ points).
 */
export function ahaBuckets(users: MemUser[]): Aha {
  const el = users.filter((u) => ageDays(u) >= AHA_MIN_AGE);
  const rows: AhaRow[] = AHA_BUCKETS.map((b) => {
    const inB = el.filter((u) => {
      const m = firstWeekMemories(u);
      return m >= b.min && m <= b.max;
    });
    const kept = inB.filter(stayedDays8to30).length;
    return { key: b.key, label: b.label, min: b.min, n: inB.length, kept, rate: inB.length ? kept / inB.length : null, small: inB.length < AHA_MIN_N };
  });
  let aha: Aha["aha"] = null;
  for (let i = 1; i < rows.length; i++) {
    const lo = rows[i - 1], hi = rows[i];
    if (lo.small || hi.small || lo.rate === null || hi.rate === null) continue;
    const jump = hi.rate - lo.rate;
    if (jump >= AHA_MIN_JUMP && (!aha || jump > aha.jump)) aha = { min: hi.min, label: hi.label, rate: hi.rate, below: lo.rate, jump };
  }
  return { eligible: el.length, kept: el.filter(stayedDays8to30).length, rows, aha, partial: el.filter((u) => ageDays(u) < 30).length };
}

// ── (b) How fast brains fill ────────────────────────────────────────────────

export const CAP = 100;
/** Days after the first sitting used for the daily pace. */
export const PACE_DAYS = 28;
/** Need at least this many days after the first sitting to have a pace. */
export const PACE_MIN_DAYS = 7;

export type MemoryPace = {
  /** People at least a day old who wrote any memory. */
  saved: Share;
  /** Median memories on the first day they wrote any (usually the import). */
  firstSitting: number | null;
  /** Median memories per day over the 28 days after that first day (people with 7+ days since). */
  perDayAfter: number | null;
  perDayN: number;
  /** Reached 100 memories, of people at least a day old. */
  hit100: Share;
  /** Median days from signup to the 100th memory, among those who got there. */
  daysTo100: number | null;
  /** Median memories in the first 7 days, among people 7+ days old. */
  firstWeek: number | null;
};

export function memoryPace(users: MemUser[]): MemoryPace {
  const dayOld = users.filter((u) => ageDays(u) >= 1);
  const savers = dayOld.filter((u) => u.memDays.length > 0);
  const firstSitting: number[] = [];
  const perDay: number[] = [];
  for (const u of savers) {
    const first = u.memDays[0];
    firstSitting.push(u.memDays.filter((d) => d === first).length);
    // Whole days lived since the first sitting (today, still running, is left out).
    const span = Math.min(PACE_DAYS, Math.floor(ageDays(u)) - first - 1);
    if (span >= PACE_MIN_DAYS) perDay.push(u.memDays.filter((d) => d > first && d <= first + span).length / span);
  }
  const hitters = dayOld.filter((u) => u.memDays.length >= CAP);
  return {
    saved: { kept: savers.length, of: dayOld.length },
    firstSitting: median(firstSitting),
    perDayAfter: median(perDay),
    perDayN: perDay.length,
    hit100: { kept: hitters.length, of: dayOld.length },
    daysTo100: median(hitters.map((u) => u.memDays[CAP - 1])),
    firstWeek: median(users.filter((u) => ageDays(u) >= 7).map(firstWeekMemories)),
  };
}

// ── (c) 30-day retention by signup week ─────────────────────────────────────

/** Monday (UTC) of the signup week: key YYYY-MM-DD and a short label. */
export function signupWeek(iso: string): { key: string; label: string } {
  const d = new Date(iso);
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7)));
  return { key: monday.toISOString().slice(0, 10), label: monday.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) };
}

export type Cohort30 = {
  key: string;
  label: string;
  size: number;
  /** Members 30+ days old (days 8–30 fully over), and how many of them were still around. */
  stayed: Share;
  /** Some members are still under 30 days old. */
  filling: boolean;
  /** Median memories in the first 7 days, among members 7+ days old. */
  firstWeek: number | null;
  /** Reached 100 memories by now. */
  hit100: number;
};

/** One row per signup week, newest first. A 30-day rate only counts people whose days 8–30 are over. */
export function cohorts30(users: MemUser[]): { rows: Cohort30[]; all: Share } {
  const groups = new Map<string, { label: string; members: MemUser[] }>();
  for (const u of users) {
    const { key, label } = signupWeek(u.signedUpAt);
    const g = groups.get(key) ?? { label, members: [] };
    g.members.push(u);
    groups.set(key, g);
  }
  const all: Share = { kept: 0, of: 0 };
  const rows = [...groups.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([key, g]) => {
      const done = g.members.filter((u) => ageDays(u) >= 30);
      const stayed = { kept: done.filter(stayedDays8to30).length, of: done.length };
      all.kept += stayed.kept;
      all.of += stayed.of;
      return {
        key,
        label: g.label,
        size: g.members.length,
        stayed,
        filling: done.length < g.members.length,
        firstWeek: median(g.members.filter((u) => ageDays(u) >= 7).map(firstWeekMemories)),
        hit100: g.members.filter((u) => u.memDays.length >= CAP).length,
      };
    });
  return { rows, all };
}

// ── (d) Which surface people use ────────────────────────────────────────────

export type SurfaceSplit = {
  /** Used xyra in some way in the last 30 days. */
  active: number;
  /** Only their AI touched xyra: connected, but they never opened or typed into it themselves. */
  aiOnly: number;
  /** Only in xyra itself (phone, web or typing), no AI. */
  appOnly: number;
  both: number;
  /** People who used each surface at all (one person can be in several). */
  people: { ai: number; phone: number; web: number; hand: number };
  /** Person-days per surface (a day with phone and AI counts once for each). */
  days: { ai: number; phone: number; web: number; hand: number };
};

export function surfaceSplit(users: MemUser[]): SurfaceSplit {
  const out: SurfaceSplit = { active: 0, aiOnly: 0, appOnly: 0, both: 0, people: { ai: 0, phone: 0, web: 0, hand: 0 }, days: { ai: 0, phone: 0, web: 0, hand: 0 } };
  for (const u of users) {
    const s = u.surface30;
    const ai = s.ai > 0;
    const app = s.phone > 0 || s.web > 0 || s.hand > 0;
    if (!ai && !app) continue;
    out.active += 1;
    if (ai && app) out.both += 1;
    else if (ai) out.aiOnly += 1;
    else out.appOnly += 1;
    for (const k of ["ai", "phone", "web", "hand"] as const) {
      if (s[k] > 0) out.people[k] += 1;
      out.days[k] += s[k];
    }
  }
  return out;
}

// ── Plain-English takeaways ─────────────────────────────────────────────────

const pct = (r: number) => `${Math.round(r * 100)}%`;
const fmtNum = (n: number) => (n >= 10 || Number.isInteger(n) ? String(Math.round(n)) : n.toFixed(1));

export function ahaTakeaway(a: Aha): { what: string; todo?: string } {
  if (a.eligible === 0) return { what: "Needs people who signed up at least 2 weeks ago." };
  if (!a.aha) {
    const big = a.rows.filter((r) => !r.small).length;
    return {
      what:
        big < 2
          ? `Only ${a.eligible} ${a.eligible === 1 ? "person is" : "people are"} 2+ weeks old: too few per group to see a jump yet. Pick "All" above for more people.`
          : "No clear jump yet: people who save more in week one don't stay much more often (so far).",
    };
  }
  return {
    what: `People who saved ${a.aha.min}+ memories in their first week stayed ${pct(a.aha.rate)} of the time, vs ${pct(a.aha.below)} just below that.`,
    todo: `make ${a.aha.min} memories in week one the goal for every new person (guided import, prompts to save more)`,
  };
}

export function paceTakeaway(p: MemoryPace): { what: string; todo?: string } {
  if (p.saved.of === 0) return { what: "No one is a day old yet." };
  if (p.firstSitting === null) return { what: "No one has saved a memory yet." };
  const days = p.perDayAfter && p.perDayAfter > 0 && p.firstSitting < CAP ? Math.ceil((CAP - p.firstSitting) / p.perDayAfter) : null;
  const what =
    `A typical person saves ${fmtNum(p.firstSitting)} on day one` +
    (p.perDayAfter !== null ? `, then about ${fmtNum(p.perDayAfter)} a day` : "") +
    (days !== null ? `: at that pace the free 100 fill in about ${days} days.` : ".");
  const todo =
    p.hit100.of >= 10 && p.hit100.kept / p.hit100.of < 0.1
      ? "few people reach the paywall: grow the first import, or more people will never be asked to pay"
      : undefined;
  return { what, todo };
}

export function surfaceTakeaway(s: SurfaceSplit): { what: string; todo?: string } {
  if (s.active === 0) return { what: "No one used xyra in the last 30 days." };
  const what = `Of ${s.active} people who used xyra in the last 30 days, ${s.aiOnly} only did it through their AI (never opened xyra), ${s.appOnly} only in the app, ${s.both} both.`;
  const todo = s.aiOnly / s.active >= 0.3 ? "a lot of people are connected but not engaged: send AI-only people a reason to open xyra (their brain, a board)" : undefined;
  return { what, todo };
}
