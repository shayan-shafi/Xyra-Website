// The hero's brain: one made-up person's life, and which app each memory came
// from. Never anyone's real data. Same shape as the app's world: life areas,
// the shelves in them, a big shelf's pages, and memories at the bottom. Every
// level opens on a few sentences written from what's under it. The same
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
  { label: "Work", sum: "You're a product designer about a year into a startup, and onboarding is yours. Nights and weekends go to a budgeting app you're building with Priya, and that's the one you light up about. This week is full: a deck for Priya by Friday, design review Thursday, and a demo on the 14th.", inside: [
    { label: "Budgeting App", sum: "A calm budgeting app you're building with Priya. Priya writes the code and you design it. Bank sync has to work before anything else ships, ten friends are testing first, and the beta is planned for February.", memories: [
      ["priya writes the code, you design", "claude"],
      ["beta is planned for february", "claude"],
    ], inside: [
      { label: "Design", sum: "It should feel calm, not like a bank. That means no red numbers, and only one question on each screen.", memories: [["no red numbers anywhere", "claude"], ["one screen, one question", "claude"]] },
      { label: "Bank Sync", sum: "The one thing that has to work at launch. You settled on Plaid, and syncing twice a day is enough for now.", memories: [["using plaid for bank sync", "claude"], ["sync twice a day is enough", "claude"]] },
      { label: "Testers", sum: "Ten friends get it before anyone else, by January. Sam has already found a bug in the login.", memories: [["ten friends testing by january", "wispr"], ["sam found the login bug", "wispr"]] },
    ] },
    { label: "Day Job", sum: "You've been a product designer here for about a year. The onboarding redesign is your biggest project, and you talk it through with Dana every Monday.", memories: [["product designer at a startup", "chatgpt"], ["leading the onboarding redesign", "chatgpt"], ["1:1 with dana on mondays", "wispr"]] },
    { label: "Meetings", sum: "Mostly Priya and the design team. You owe Priya a deck by Friday, design review is Thursday at 2, and the demo moved to the 14th.", memories: [["promised priya the deck by friday", "wispr"], ["design review is thursday at 2", "wispr"], ["demo moved to the 14th", "wispr"]] },
    { label: "Writing Style", sum: "You write short and warm. The ask goes in the first line, and there are never any exclamation marks.", memories: [["no exclamation marks in emails", "claude"], ["always lead with the ask", "claude"]] },
  ] },
  { label: "Health", sum: "You lift three times a week on a push, pull, legs split, and you're building up to a 10k. Bench is climbing, but your left knee gets sore after squats. Sleep averages 7h 10m and slips when work gets busy. You're allergic to peanuts.", inside: [
    { label: "Workouts", sum: "Three workouts this week, the last one a 52 minute push day. Upper body is getting stronger quickly. Legs are the careful part, because of your left knee.", memories: [
      ["3 workouts this week", "health"],
      ["push day yesterday, 52 minutes", "health"],
    ], inside: [
      { label: "Push", sum: "Your strongest day. Bench is up to 185 for 5, and your shoulders feel better when you warm them up first.", memories: [["bench is up to 185 for 5", "health"], ["shoulders feel best warmed up", "chatgpt"]] },
      { label: "Legs", sum: "Go lighter on squats for now. Your left knee is sore after them, so box jumps are out too.", memories: [["left knee is sore after squats", "chatgpt"], ["box jumps are out", "chatgpt"]] },
      { label: "Runs", sum: "You're building up to a 10k. Your longest run is 4.1 miles so far, and your pace has come down 20 seconds.", memories: [["longest run is 4.1 miles", "health"], ["pace is down 20 seconds", "health"]] },
    ] },
    { label: "Sleep", sum: "You average 7h 10m, but last night was 6h 40m. Coffee after 2pm is usually what keeps you up.", memories: [["slept 6h 40m last night", "health"], ["averages 7h 10m this month", "health"], ["no coffee after 2pm", "chatgpt"]] },
    { label: "Steps", sum: "About 8,000 a day. Tuesdays are your biggest walking day.", memories: [["8,214 steps yesterday", "health"], ["walks most on tuesdays", "health"]] },
    { label: "Food", sum: "You're allergic to peanuts, so that comes first in any recipe. Breakfast has to take under five minutes.", memories: [["allergic to peanuts", "chatgpt"], ["breakfast in under 5 minutes", "chatgpt"]] },
  ] },
  { label: "Personal", sum: "You're 23, grew up in Houston and live in San Francisco now. You're a night owl who thinks best out loud, so your good ideas usually show up late. Your lease ends in July and you want more light in the next place. Sundays are for guitar.", inside: [
    { label: "About You", sum: "You're 23 and grew up in Houston. You do your best thinking out loud and late at night, so talking something through works better for you than writing it down.", memories: [["you're 23", "claude"], ["you grew up in houston", "chatgpt"], ["you think best out loud", "claude"], ["you're a night owl", "claude"]] },
    { label: "Home", sum: "You live in San Francisco, and your lease ends in July. More natural light is the one thing you want from the next place.", memories: [["you live in san francisco", "gemini"], ["lease ends in july", "gemini"], ["wants more light next time", "gemini"]] },
    { label: "Music", sum: "You're about a month into guitar. You practice on Sundays, when the week is quiet.", memories: [["learning guitar", "gemini"], ["practices on sundays", "gemini"]] },
    { label: "Recipes", sum: "You cook in one pan or not at all. Thai food is the favorite, always without cilantro.", memories: [["one-pan dinners only", "chatgpt"], ["thai food, no cilantro", "chatgpt"]] },
  ] },
  { label: "Social", sum: "Priya is your best friend and your cofounder, and you two meet every Thursday at 4. You call your mom on Sundays, and Leo graduates in May. The design club wants a demo from you at the next meetup.", inside: [
    { label: "Priya", sum: "Your best friend and the other half of the app. You meet Thursdays at 4. Priya is moving in March, so plan around that month.", memories: [["meets priya thursdays at 4", "wispr"], ["priya is moving in march", "wispr"]] },
    { label: "Family", sum: "You call your mom every Sunday, and her birthday is March 3. Your younger brother Leo graduates in May.", memories: [["mom's birthday is march 3", "chatgpt"], ["calls mom on sundays", "chatgpt"], ["leo graduates in may", "chatgpt"]] },
    { label: "Design Club", sum: "They asked you for a demo. The next meetup is Wednesday, so that's the one to be ready for.", memories: [["design club wants a demo", "wispr"], ["next meetup is wednesday", "wispr"]] },
  ] },
  { label: "Goals", sum: "Three big things this year. The app is in the App Store by spring, your first 10k is in April, and you spend two weeks in Japan in June. They line up well: launch, race, then rest.", inside: [
    { label: "Japan", sum: "Two weeks in June, starting in Kyoto and ending in Tokyo. Flights are cheapest if you book on a Tuesday, and the savings are already on track.", memories: [
      ["two weeks in japan this june", "gemini"],
      ["flights are cheapest on tuesdays", "gemini"],
    ], inside: [
      { label: "Kyoto", sum: "The slow half of the trip. Two nights in a ryokan, and temples before 8am to beat the crowds.", memories: [["two nights in a ryokan", "gemini"], ["temples before 8am", "gemini"]] },
      { label: "Tokyo", sum: "The food half of the trip. You want to stay near Shimokitazawa and find a tiny ramen counter.", memories: [["staying near shimokitazawa", "gemini"], ["wants a tiny ramen counter", "gemini"]] },
    ] },
    { label: "Launch", sum: "The app goes in the App Store by spring. You want to charge from day one so you find out early if it's worth paying for.", memories: [["app store by spring", "claude"], ["charge from day one", "claude"]] },
    { label: "First 10k", sum: "Race day is in April. The plan is three runs a week until then.", memories: [["first 10k is in april", "health"], ["three runs a week until then", "health"]] },
  ] },
  { label: "Learning", sum: "Japanese is the big one, with a 40 day streak and a trip in June to use it on. You're also picking up SwiftUI so you can prototype on your own. In everything, you learn faster from real examples than from theory.", inside: [
    { label: "Japanese", sum: "You're on a 40 day streak. Particles still trip you up, and real menus teach you more than flashcards do.", memories: [["40-day japanese streak", "chatgpt"], ["mixes up particles", "chatgpt"], ["learns best from menus", "gemini"]] },
    { label: "Reading", sum: "You're in the middle of Thinking, Fast and Slow. It's longer than you like: most of your picks are under 250 pages.", memories: [["reading thinking, fast and slow", "gemini"], ["likes books under 250 pages", "gemini"]] },
    { label: "Swift", sum: "You're learning SwiftUI so you can build your own prototypes. Show the example first, then explain it.", memories: [["learning swiftui", "claude"], ["wants examples before theory", "claude"]] },
  ] },
  { label: "Finance", sum: "You put $400 a month toward Japan before anything else. Eating out twice a week is the part that creeps up. Rent has to stay under $2,400, and the side income means one extra tax form in February.", inside: [
    { label: "Budget", sum: "Japan gets $400 a month, off the top. Eating out about twice a week is the first place to cut if a month runs tight.", memories: [["saves $400 a month for japan", "chatgpt"], ["eats out twice a week", "chatgpt"]] },
    { label: "Rent", sum: "Your limit is $2,400. You'd split a two-bedroom if it got you a better place.", memories: [["rent budget is $2,400", "gemini"], ["would split a two-bedroom", "gemini"]] },
    { label: "Taxes", sum: "You file in February to get it over with. The side income needs a 1099, so keep those payments separate.", memories: [["files taxes in february", "claude"], ["side income needs a 1099", "claude"]] },
  ] },
  { label: "Ideas", sum: "Mostly small tools that fix one annoying thing for friends, said out loud on walks. The one you keep coming back to isn't an app at all: a podcast of your grandpa's stories.", inside: [
    { label: "App Ideas", sum: "Small tools for friends. One splits rent by room size, the other keeps a shared list for group trips.", memories: [["an app that splits rent by room", "wispr"], ["a shared list for group trips", "wispr"]] },
    { label: "Podcast", sum: "Your grandpa's stories, recorded while he can still tell them. Start with the one from 1974, it's his best.", memories: [["a podcast with grandpa", "wispr"], ["he tells the 1974 story best", "wispr"]] },
    { label: "Gifts", sum: "Things people mentioned once and you wrote down. A film camera for Priya, a garden bed for your mom.", memories: [["film camera for priya", "chatgpt"], ["garden bed for mom", "chatgpt"]] },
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
