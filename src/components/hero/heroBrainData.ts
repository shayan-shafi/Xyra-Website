// The hero's brain: one made-up person's life, and which app each piece came
// from. Never anyone's real data. Same shape as the app's world: life areas,
// the shelves in them, and a big shelf's pages (xyrav2 BrainGraph3D).

export type SourceKey = "chatgpt" | "claude" | "gemini" | "wispr" | "health";
export const SOURCES: { key: SourceKey; label: string; tint: string }[] = [
  { key: "chatgpt", label: "chatgpt", tint: "#10a37f" },
  { key: "claude", label: "claude", tint: "#d97757" },
  { key: "gemini", label: "gemini", tint: "#7b6cf0" },
  { key: "wispr", label: "wispr flow", tint: "#2f2b45" },
  { key: "health", label: "apple health", tint: "#fa3c5a" },
];

export type Page = { label: string; line: string };
export type Shelf = { label: string; from: SourceKey; n: number; lines: string[]; pages?: Page[] };
export type Area = { label: string; shelves: Shelf[] };

export const AREAS: Area[] = [
  { label: "Work", shelves: [
    { label: "Side Project", from: "claude", n: 40, lines: ["building a budgeting app on weekends", "stack is react native and supabase"], pages: [
      { label: "Bank Sync", line: "bank sync ships before anything else" },
      { label: "Design", line: "wants it to feel calm, not like a bank" },
      { label: "Testers", line: "ten friends testing by january" },
    ] },
    { label: "Career", from: "chatgpt", n: 14, lines: ["wants a product role after graduation", "interned at a fintech last summer"] },
    { label: "Meetings", from: "wispr", n: 22, lines: ["promised priya the deck by friday", "demo for the design club is on the 14th"] },
    { label: "Writing Style", from: "claude", n: 6, lines: ["short emails, no exclamation marks", "likes one clear recommendation"] },
  ] },
  { label: "Learning", shelves: [
    { label: "Econ 341", from: "chatgpt", n: 30, lines: ["problem set 7 is due friday", "gets stuck on elasticity"], pages: [
      { label: "Elasticity", line: "worked examples help more than definitions" },
      { label: "Problem Sets", line: "starts them two days before they're due" },
    ] },
    { label: "Essays", from: "claude", n: 12, lines: ["writes drafts by talking, edits later", "thesis goes in the first paragraph"] },
    { label: "Reading List", from: "gemini", n: 9, lines: ["halfway through thinking, fast and slow", "wants short books for the train"] },
    { label: "Exams", from: "chatgpt", n: 7, lines: ["macro final is on the 19th", "studies best in two-hour blocks"] },
  ] },
  { label: "Health", shelves: [
    { label: "Workouts", from: "health", n: 34, lines: ["push day yesterday, 52 minutes", "three workouts this week"], pages: [
      { label: "Push", line: "bench is up to 185 for 5" },
      { label: "Legs", line: "left knee gets sore after squats" },
      { label: "Runs", line: "longest run so far is 4.1 miles" },
    ] },
    { label: "Sleep", from: "health", n: 28, lines: ["slept 6h 40m last night", "averages 7h 10m this month"] },
    { label: "Steps", from: "health", n: 12, lines: ["8,214 steps yesterday", "walks most on tuesdays"] },
    { label: "Food", from: "chatgpt", n: 9, lines: ["allergic to peanuts", "wants quick breakfasts with protein"] },
  ] },
  { label: "Social", shelves: [
    { label: "Priya", from: "wispr", n: 15, lines: ["building the budgeting app with priya", "meets every thursday at 4"] },
    { label: "Mom", from: "chatgpt", n: 5, lines: ["mom's birthday is march 3", "loves anything for the garden"] },
    { label: "Design Club", from: "wispr", n: 10, lines: ["design club wants a ten-minute demo", "next meeting is wednesday"] },
  ] },
  { label: "Personal", shelves: [
    { label: "About You", from: "claude", n: 20, lines: ["from houston, night owl", "thinks best out loud"] },
    { label: "Places", from: "gemini", n: 11, lines: ["favorite study spot is the fourth floor", "looking for a one-bedroom near campus"] },
    { label: "Music", from: "gemini", n: 8, lines: ["learning guitar, about a month in", "practices on sundays"] },
    { label: "Recipes", from: "chatgpt", n: 6, lines: ["one-pan dinners under 30 minutes", "chicken thighs, never breasts"] },
  ] },
  { label: "Goals", shelves: [
    { label: "Japan Trip", from: "gemini", n: 26, lines: ["two weeks in japan this june", "kyoto first, then tokyo"], pages: [
      { label: "Kyoto", line: "wants a ryokan for two nights" },
      { label: "Tokyo", line: "staying near shimokitazawa" },
    ] },
    { label: "Launch", from: "claude", n: 13, lines: ["in the app store by spring break", "charge from day one"] },
    { label: "Run A 10k", from: "health", n: 9, lines: ["first 10k is in april", "pace is down 20 seconds"] },
  ] },
  { label: "Finance", shelves: [
    { label: "Budget", from: "chatgpt", n: 16, lines: ["saving $300 a month for japan", "eats out about twice a week"] },
    { label: "Rent", from: "gemini", n: 5, lines: ["lease ends in july", "wants to stay under $1,100"] },
    { label: "Internship Pay", from: "claude", n: 4, lines: ["half the internship pay went to savings", "taxes are done through april"] },
  ] },
  { label: "Ideas", shelves: [
    { label: "Voice Notes", from: "wispr", n: 18, lines: ["an app that splits rent by room size", "a podcast with grandpa's stories"] },
    { label: "App Names", from: "claude", n: 8, lines: ["likes one-syllable app names", "no names that end in -ly"] },
    { label: "Gifts", from: "chatgpt", n: 6, lines: ["raised garden bed for mom", "film camera for priya"] },
  ] },
];
