// The hero's brain: one made-up person's life, and which app each memory came
// from. Never anyone's real data. Same shape as the app's world: life areas,
// the shelves in them, a big shelf's pages, and memories at the bottom. Every
// level opens on a short summary written from what's under it. The same
// one-liners float up from the nodes as they land, so keep them short.

export type SourceKey = "chatgpt" | "claude" | "gemini" | "wispr" | "health";
export const SOURCES: { key: SourceKey; label: string; tint: string }[] = [
  { key: "chatgpt", label: "chatgpt", tint: "#10a37f" },
  { key: "claude", label: "claude", tint: "#d97757" },
  { key: "gemini", label: "gemini", tint: "#7b6cf0" },
  { key: "wispr", label: "wispr flow", tint: "#2f2b45" },
  { key: "health", label: "apple health", tint: "#fa3c5a" },
];

export type Memory = [text: string, from: SourceKey];
/** A life area, a shelf or a page: a summary, then what's inside it. */
export type File = { label: string; sum: string; memories?: Memory[]; inside?: File[] };

export const AREAS: File[] = [
  { label: "Work", sum: "You design at a small startup and build a budgeting app with Priya on weekends. The app is what you care about most.", inside: [
    { label: "Budgeting App", sum: "A calm budgeting app, built with Priya. Bank sync ships first.", memories: [
      ["priya writes the code, you design", "claude"],
      ["beta is planned for february", "claude"],
    ], inside: [
      { label: "Design", sum: "It should feel calm, not like a bank.", memories: [["no red numbers anywhere", "claude"], ["one screen, one question", "claude"]] },
      { label: "Bank Sync", sum: "The one thing that has to work at launch.", memories: [["using plaid for bank sync", "claude"], ["sync twice a day is enough", "claude"]] },
      { label: "Testers", sum: "Ten friends are trying it first.", memories: [["ten friends testing by january", "wispr"], ["sam found the login bug", "wispr"]] },
    ] },
    { label: "Day Job", sum: "Product designer, about a year in. Onboarding is yours.", memories: [["product designer at a startup", "chatgpt"], ["leading the onboarding redesign", "chatgpt"], ["1:1 with dana on mondays", "wispr"]] },
    { label: "Meetings", sum: "Mostly Priya and the design team. You owe Priya a deck.", memories: [["promised priya the deck by friday", "wispr"], ["design review is thursday at 2", "wispr"], ["demo moved to the 14th", "wispr"]] },
    { label: "Writing Style", sum: "Short and warm, one clear ask.", memories: [["no exclamation marks in emails", "claude"], ["always lead with the ask", "claude"]] },
  ] },
  { label: "Health", sum: "You lift three times a week and run on Sundays. Sleep slips when work gets busy.", inside: [
    { label: "Workouts", sum: "Push, pull, legs. Bench is climbing, the left knee needs care.", memories: [
      ["3 workouts this week", "health"],
      ["push day yesterday, 52 minutes", "health"],
    ], inside: [
      { label: "Push", sum: "Your strongest day.", memories: [["bench is up to 185 for 5", "health"], ["shoulders feel best warmed up", "chatgpt"]] },
      { label: "Legs", sum: "Go lighter on squats for now.", memories: [["left knee is sore after squats", "chatgpt"], ["box jumps are out", "chatgpt"]] },
      { label: "Runs", sum: "Building up to a 10k.", memories: [["longest run is 4.1 miles", "health"], ["pace is down 20 seconds", "health"]] },
    ] },
    { label: "Sleep", sum: "Around seven hours, less on weeknights.", memories: [["slept 6h 40m last night", "health"], ["averages 7h 10m this month", "health"], ["no coffee after 2pm", "chatgpt"]] },
    { label: "Steps", sum: "About 8,000 a day, most of it commuting.", memories: [["8,214 steps yesterday", "health"], ["walks most on tuesdays", "health"]] },
    { label: "Food", sum: "Quick, high protein, and no peanuts.", memories: [["allergic to peanuts", "chatgpt"], ["breakfast in under 5 minutes", "chatgpt"]] },
  ] },
  { label: "Personal", sum: "You're 23, live in San Francisco, and think best out loud, usually late at night.", inside: [
    { label: "About You", sum: "A night owl from Houston who talks ideas through.", memories: [["you're 23", "claude"], ["you grew up in houston", "chatgpt"], ["you think best out loud", "claude"], ["you're a night owl", "claude"]] },
    { label: "Home", sum: "A small place in the Mission, with a lease up in July.", memories: [["you live in san francisco", "gemini"], ["lease ends in july", "gemini"], ["wants more light next time", "gemini"]] },
    { label: "Music", sum: "A month into guitar.", memories: [["learning guitar", "gemini"], ["practices on sundays", "gemini"]] },
    { label: "Recipes", sum: "One pan, under 30 minutes.", memories: [["one-pan dinners only", "chatgpt"], ["thai food, no cilantro", "chatgpt"]] },
  ] },
  { label: "Social", sum: "Priya is your closest friend and your cofounder. You call your mom every Sunday.", inside: [
    { label: "Priya", sum: "Best friend, and the other half of the app.", memories: [["meets priya thursdays at 4", "wispr"], ["priya is moving in march", "wispr"]] },
    { label: "Family", sum: "Mom in Houston, a younger brother in college.", memories: [["mom's birthday is march 3", "chatgpt"], ["calls mom on sundays", "chatgpt"], ["leo graduates in may", "chatgpt"]] },
    { label: "Design Club", sum: "Monthly meetup. You're demoing next.", memories: [["design club wants a demo", "wispr"], ["next meetup is wednesday", "wispr"]] },
  ] },
  { label: "Goals", sum: "Launch the app, run a 10k in April, and make it to Japan in June.", inside: [
    { label: "Japan", sum: "Two weeks in June. Kyoto first, then Tokyo.", memories: [
      ["two weeks in japan this june", "gemini"],
      ["flights are cheapest on tuesdays", "gemini"],
    ], inside: [
      { label: "Kyoto", sum: "Slow days and one nice stay.", memories: [["two nights in a ryokan", "gemini"], ["temples before 8am", "gemini"]] },
      { label: "Tokyo", sum: "Food first.", memories: [["staying near shimokitazawa", "gemini"], ["wants a tiny ramen counter", "gemini"]] },
    ] },
    { label: "Launch", sum: "In the App Store by spring.", memories: [["app store by spring", "claude"], ["charge from day one", "claude"]] },
    { label: "First 10k", sum: "Race day is in April and you're on pace.", memories: [["first 10k is in april", "health"], ["three runs a week until then", "health"]] },
  ] },
  { label: "Learning", sum: "You're learning Japanese for the trip and reading about how people decide things.", inside: [
    { label: "Japanese", sum: "A few months in. Reading beats speaking.", memories: [["40-day japanese streak", "chatgpt"], ["mixes up particles", "chatgpt"], ["learns best from menus", "gemini"]] },
    { label: "Reading", sum: "Short books, mostly on decisions.", memories: [["reading thinking, fast and slow", "gemini"], ["likes books under 250 pages", "gemini"]] },
    { label: "Swift", sum: "Enough to prototype on your own.", memories: [["learning swiftui", "claude"], ["wants examples before theory", "claude"]] },
  ] },
  { label: "Finance", sum: "You save $400 a month for Japan and keep the rest simple.", inside: [
    { label: "Budget", sum: "Eating out is the one that creeps up.", memories: [["saves $400 a month for japan", "chatgpt"], ["eats out twice a week", "chatgpt"]] },
    { label: "Rent", sum: "Looking for something under $2,400.", memories: [["rent budget is $2,400", "gemini"], ["would split a two-bedroom", "gemini"]] },
    { label: "Taxes", sum: "Filed early last year, same plan now.", memories: [["files taxes in february", "claude"], ["side income needs a 1099", "claude"]] },
  ] },
  { label: "Ideas", sum: "Mostly small tools for friends, said out loud on walks.", inside: [
    { label: "App Ideas", sum: "Small tools that fix one annoying thing.", memories: [["an app that splits rent by room", "wispr"], ["a shared list for group trips", "wispr"]] },
    { label: "Podcast", sum: "Your grandpa's stories, recorded.", memories: [["a podcast with grandpa", "wispr"], ["he tells the 1974 story best", "wispr"]] },
    { label: "Gifts", sum: "Things people mentioned once.", memories: [["film camera for priya", "chatgpt"], ["garden bed for mom", "chatgpt"]] },
  ] },
];

/** Every memory under a file, its pages' included. */
export const memoriesIn = (f: File): Memory[] => [...(f.memories ?? []), ...(f.inside ?? []).flatMap(memoriesIn)];
/** "Goals/Japan/Kyoto" → the files on the way down, top first. */
export const pathTo = (id: string): File[] => {
  const out: File[] = [];
  let list = AREAS;
  for (const name of id.split("/")) {
    const f = list.find((x) => x.label === name);
    if (!f) break;
    out.push(f);
    list = f.inside ?? [];
  }
  return out;
};
