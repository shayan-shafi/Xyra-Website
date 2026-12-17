// The hero's example brain: one made-up student's life, and which app each
// piece came from. Never anyone's real data. The folders are the app's own
// (packages/shared brainWorld). Wispr brings meeting notes and Apple Health
// (the iPhone app) brings health, because that's what each one sends today.

export type SourceKey = "chatgpt" | "claude" | "gemini" | "wispr" | "health";

export type Shelf = { id: string; label: string; from: SourceKey; n: number; lines: string[] };
export type Folder = { key: string; label: string; shelves: Shelf[] };

/** In the order they connect. `tint` colours that app's memories in the brain. */
export const SOURCES: { key: SourceKey; label: string; tint: string; brings: string }[] = [
  { key: "chatgpt", label: "chatgpt", tint: "#5f9c8d", brings: "what it picked up from your chats" },
  { key: "claude", label: "claude", tint: "#D97757", brings: "your projects and how you like to work" },
  { key: "gemini", label: "gemini", tint: "#8E75B2", brings: "plans, places and things you looked up" },
  { key: "wispr", label: "wispr flow", tint: "#3f6fd8", brings: "notes from your meetings" },
  { key: "health", label: "apple health", tint: "#ee4b6a", brings: "sleep, steps and workouts from your iphone" },
];

export const FOLDERS: Folder[] = [
  { key: "learning", label: "learning", shelves: [
    { id: "econ", label: "econ 341", from: "chatgpt", n: 9, lines: ["problem set 7 is due friday", "gets stuck on elasticity, wants worked examples"] },
    { id: "essays", label: "essays", from: "claude", n: 6, lines: ["prof. alvarez wants the thesis in the first paragraph", "writes drafts by talking, edits later"] },
    { id: "reading", label: "reading list", from: "gemini", n: 5, lines: ["halfway through thinking, fast and slow", "wants short books for the train"] },
    { id: "exams", label: "exams", from: "chatgpt", n: 4, lines: ["macro final is on the 19th", "studies best in two-hour blocks"] },
  ] },
  { key: "work", label: "work", shelves: [
    { id: "side-project", label: "side project", from: "claude", n: 12, lines: ["building a budgeting app on weekends", "stack is react native and supabase"] },
    { id: "career", label: "career", from: "chatgpt", n: 8, lines: ["wants a product role after graduation", "interned at a fintech last summer"] },
    { id: "meetings", label: "meetings", from: "wispr", n: 7, lines: ["promised priya the deck by friday", "demo for the design club is on the 14th"] },
    { id: "writing-style", label: "writing style", from: "claude", n: 4, lines: ["short emails, no exclamation marks", "likes one clear recommendation"] },
  ] },
  { key: "health", label: "health", shelves: [
    { id: "sleep", label: "sleep", from: "health", n: 14, lines: ["6h 40m last night", "averages 7h 10m this month"] },
    { id: "workouts", label: "workouts", from: "health", n: 11, lines: ["push day yesterday, 52 minutes", "three workouts this week"] },
    { id: "food", label: "food", from: "chatgpt", n: 5, lines: ["allergic to peanuts", "wants quick breakfasts with protein"] },
    { id: "steps", label: "steps", from: "health", n: 9, lines: ["8,214 steps yesterday", "walks most on tuesdays"] },
  ] },
  { key: "social", label: "people", shelves: [
    { id: "priya", label: "priya", from: "wispr", n: 5, lines: ["co-building the budgeting app", "meets every thursday at 4"] },
    { id: "mom", label: "mom", from: "chatgpt", n: 3, lines: ["birthday is march 3", "loves anything for the garden"] },
    { id: "club", label: "design club", from: "wispr", n: 4, lines: ["asked for a ten-minute demo", "next meeting is wednesday"] },
  ] },
  { key: "personal", label: "personal", shelves: [
    { id: "places", label: "places", from: "gemini", n: 6, lines: ["favorite study spot is the fourth floor", "looking for a one-bedroom near campus"] },
    { id: "about", label: "about you", from: "claude", n: 8, lines: ["from houston, night owl", "thinks best out loud"] },
    { id: "music", label: "music", from: "gemini", n: 4, lines: ["learning guitar, about a month in", "practices on sundays"] },
  ] },
  { key: "goals", label: "goals", shelves: [
    { id: "japan", label: "japan trip", from: "gemini", n: 7, lines: ["two weeks in june", "kyoto first, then tokyo"] },
    { id: "launch", label: "launch the app", from: "claude", n: 6, lines: ["ten friends testing by january", "bank sync comes first"] },
    { id: "run", label: "run a 10k", from: "health", n: 5, lines: ["longest run so far is 4.1 miles", "pace is down 20 seconds"] },
  ] },
];

export const sourceOf = (k: SourceKey) => SOURCES.find((s) => s.key === k)!;
export const TOTAL = FOLDERS.reduce((a, f) => a + f.shelves.reduce((b, s) => b + s.n, 0), 0);
