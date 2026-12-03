// "What do people use xyra for?" without reading anything they wrote: which
// life area each memory and board is filed under, who wrote each memory (them
// in the app, their outside AI over MCP, or a connector sync), and which AIs
// they connected. Pure and self-contained (no value imports) so `npm test`
// can load it.
//
// Areas are the app's own buckets (xv-events packages/shared memoryMap.ts
// MEMORY_BUCKETS). Memories carry their bucket (user_facts.bucket,
// brain_notes.bucket). Boards are bucketed the way the app's Brain view does
// it (packages/shared brainWorld.ts brainCategoryOf): where the user put it
// (metadata.brain_bucket) → what its name says → life_area → template type.
// The name is only matched against those patterns here, never shown or kept.

export const AREAS = ["work", "learning", "health", "finance", "social", "personal", "goals", "other"] as const;
export type AreaKey = (typeof AREAS)[number];

export const AREA_LABEL: Record<AreaKey, string> = {
  work: "Work",
  learning: "Learning",
  health: "Health",
  finance: "Money",
  social: "People",
  personal: "Personal",
  goals: "Goals",
  other: "Other",
};

const AREA_SET = new Set<string>(AREAS);
export const asArea = (v: unknown): AreaKey => {
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  return AREA_SET.has(s) ? (s as AreaKey) : "other";
};

// ── boards (mirrors brainWorld.ts) ──────────────────────────────────────────

const TITLE_TO_AREA: [AreaKey, RegExp][] = [
  ["health", /\b(work(ing)? ?outs?|health|fitness|gym|diet|nutrition|sleep|medical|doctors?|therapy|mental health|running|lifting)\b/],
  ["work", /\b(work|job|jobs|career|office|startup|business|company|clients?|meetings?|freelance|side hustle)\b/],
  ["finance", /\b(money|finances?|budget|spending|expenses|investing|investments?|savings|bills)\b/],
  ["learning", /\b(school|class|classes|study|studies|studying|courses?|homework|college|university|learning)\b/],
  ["social", /\b(friends?|family|dating|relationships?|networking|contacts)\b/],
  ["goals", /\b(goals?)\b/],
  ["personal", /\b(personal|private|home)\b/],
];

const LIFE_AREA: Record<string, AreaKey> = {
  fitness: "health", nutrition: "health", sleep: "health", mental_health: "health",
  work: "work", learning: "learning", relationships: "social", finance: "finance", creative: "personal",
};

// Raw board `type` → area, via the app's canonical template types.
const TYPE_AREA: [AreaKey, string[]][] = [
  ["health", ["meditation", "mindfulness", "meditate", "yoga", "pilates", "climbing", "climb", "bouldering", "boulder", "crag", "period", "menstrual", "cycle_tracker", "period_tracker", "run", "running", "runs", "cardio", "jogging", "walk", "walking", "hike", "hiking", "trek", "trekking", "movement", "workout", "workouts", "gym", "fitness", "exercise", "lifting", "strength", "diet", "nutrition", "meals", "food", "sleep", "sleep_tracker", "sleep_log", "rest", "zzz", "weight", "weight_tracker", "weigh_in", "body_weight", "hydration", "water", "drinks", "drink", "health"]],
  ["work", ["jobs", "job", "careers", "job_hunt", "applications", "signal_noise", "signal-noise", "attention", "deep_work", "focus", "content_calendar", "content", "content_planner", "posting_calendar", "social_calendar", "social_media", "socials", "editorial_calendar", "creator_calendar", "todo", "task", "tasks", "project", "to-do", "to_do", "checklist", "calendar", "schedule", "planner", "agenda", "appointments", "itinerary", "email", "inbox", "mail"]],
  ["finance", ["finance", "finances", "budget", "money", "expenses", "spending", "receipts", "receipt", "expense"]],
  ["learning", ["homework", "assignments", "assignment", "school", "schoolwork", "coursework", "classes", "class", "courses", "student", "reading", "books", "book", "book_tracker", "library"]],
  ["social", ["networking", "contacts", "people", "rolodex", "crm", "address_book", "follow_ups", "team", "roster", "birthdays", "birthday"]],
  ["personal", ["links", "bookmarks", "saves", "saved_links", "read_later", "locations", "location", "places", "place", "pins", "saved_places", "spots", "map", "maps", "habit", "habits", "routine", "daily_routine", "routines", "streak", "streaks", "vault", "passwords", "secrets", "credentials", "journal", "diary", "notes", "note", "notepad", "scratchpad", "memo", "movies", "movie", "films", "film", "cinema", "shows", "concerts", "concert", "raves", "rave", "gigs", "festivals"]],
  ["goals", ["goals", "goal", "targets", "objectives"]],
];
const TYPE_TO_AREA = new Map<string, AreaKey>();
for (const [area, raws] of TYPE_AREA) for (const r of raws) if (!TYPE_TO_AREA.has(r)) TYPE_TO_AREA.set(r, area);

export type BoardFiling = { type?: string | null; title?: string | null; life_area?: string | null; bucket?: string | null };

/** The life area a board belongs to, the way the app's Brain view files it. */
export function boardArea(d: BoardFiling): AreaKey {
  const put = d.bucket?.trim().toLowerCase();
  if (put && AREA_SET.has(put)) return put as AreaKey;
  const title = String(d.title ?? "").toLowerCase().replace(/[_-]+/g, " ");
  for (const [key, re] of TITLE_TO_AREA) if (re.test(title)) return key;
  const life = d.life_area?.toLowerCase();
  if (life && LIFE_AREA[life]) return LIFE_AREA[life];
  const t = String(d.type ?? "").trim().toLowerCase();
  return (t && TYPE_TO_AREA.get(t)) || "other";
}

// ── who wrote a memory ──────────────────────────────────────────────────────

export type Writer = "hand" | "ai" | "connector";
export const WRITER_LABEL: Record<Writer, string> = { hand: "In xyra", ai: "Their AI", connector: "Connected apps" };

/** user_facts / brain_notes `source` → who put it there. */
export function writerOf(source: string | null | undefined): Writer {
  const s = (source ?? "").toLowerCase();
  if (s.startsWith("agent")) return "ai";
  if (s.startsWith("connector")) return "connector";
  return "hand";
}

// ── who wrote memories, by time window ──────────────────────────────────────

export const WRITER_WINDOWS = [
  { key: "7", label: "7 days", days: 7 },
  { key: "30", label: "30 days", days: 30 },
  { key: "60", label: "60 days", days: 60 },
  { key: "90", label: "90 days", days: 90 },
  { key: "all", label: "All time", days: null },
] as const;
export type WriterWindow = (typeof WRITER_WINDOWS)[number]["key"];

/**
 * Memories (facts + notes still in the brain) per writer, saved in each window.
 * Only the given accounts (real ones: no team, test or hidden).
 */
export function writtenByWindow(
  rows: { user_id: string; created_at: string | null; source: string | null; status?: string | null }[],
  ids: Set<string>,
  now: number,
): Record<WriterWindow, Record<Writer, number>> {
  const out = Object.fromEntries(WRITER_WINDOWS.map((w) => [w.key, { hand: 0, ai: 0, connector: 0 }])) as Record<WriterWindow, Record<Writer, number>>;
  for (const r of rows) {
    if ((r.status ?? "active") !== "active" || !ids.has(r.user_id)) continue;
    const who = writerOf(r.source);
    const t = r.created_at ? Date.parse(r.created_at) : NaN;
    for (const w of WRITER_WINDOWS) {
      if (w.days === null || (Number.isFinite(t) && now - t < w.days * 86_400_000)) out[w.key][who] += 1;
    }
  }
  return out;
}

// ── per person ──────────────────────────────────────────────────────────────

export type AreaCount = { key: AreaKey; memories: number; boards: number };
export type Usage = {
  /** Areas with anything in them, biggest first (memories + boards). */
  areas: AreaCount[];
  written: Record<Writer, number>;
};

export const emptyUsage = (): Usage => ({ areas: [], written: { hand: 0, ai: 0, connector: 0 } });

/** Running per-user tally; call done() for the sorted Usage. */
export class UsageTally {
  private mem = new Map<AreaKey, number>();
  private boards = new Map<AreaKey, number>();
  written: Record<Writer, number> = { hand: 0, ai: 0, connector: 0 };
  memory(bucket: unknown, source: string | null | undefined) {
    const a = asArea(bucket);
    this.mem.set(a, (this.mem.get(a) ?? 0) + 1);
    this.written[writerOf(source)] += 1;
  }
  board(d: BoardFiling) {
    const a = boardArea(d);
    this.boards.set(a, (this.boards.get(a) ?? 0) + 1);
  }
  done(): Usage {
    const areas = AREAS.map((key) => ({ key, memories: this.mem.get(key) ?? 0, boards: this.boards.get(key) ?? 0 }))
      .filter((a) => a.memories + a.boards > 0)
      .sort((a, b) => b.memories + b.boards - (a.memories + a.boards) || AREAS.indexOf(a.key) - AREAS.indexOf(b.key));
    return { areas, written: { ...this.written } };
  }
}

/**
 * The 1–2 areas someone mostly uses xyra for: the top one, plus the second
 * when it holds at least a third as much. "Other" only when it's all there is.
 */
export function topAreas(u: Usage, max = 2): AreaKey[] {
  const named = u.areas.filter((a) => a.key !== "other");
  const list = named.length ? named : u.areas;
  if (!list.length) return [];
  const size = (a: AreaCount) => a.memories + a.boards;
  const out = [list[0].key];
  for (const a of list.slice(1, max)) if (size(a) * 3 >= size(list[0])) out.push(a.key);
  return out;
}

// ── everyone ────────────────────────────────────────────────────────────────

export type UsageOverview = {
  /** Per area: people with anything there, and the memories + boards in it. */
  areas: { key: AreaKey; users: number; memories: number; boards: number }[];
  written: Record<Writer, number>;
};

export function usageOverview(list: { usage: Usage }[]): UsageOverview {
  const by = new Map<AreaKey, { key: AreaKey; users: number; memories: number; boards: number }>();
  const written: Record<Writer, number> = { hand: 0, ai: 0, connector: 0 };
  for (const { usage } of list) {
    for (const a of usage.areas) {
      const row = by.get(a.key) ?? { key: a.key, users: 0, memories: 0, boards: 0 };
      row.users += 1;
      row.memories += a.memories;
      row.boards += a.boards;
      by.set(a.key, row);
    }
    for (const w of ["hand", "ai", "connector"] as const) written[w] += usage.written[w];
  }
  const areas = [...by.values()].sort((a, b) => b.users - a.users || b.memories + b.boards - (a.memories + a.boards));
  return { areas, written };
}
