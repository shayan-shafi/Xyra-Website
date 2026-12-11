// What xyra does today, for the admin Docs tab's "draft with AI" button: the
// draft may only describe what's written here, so it never invents a feature.
// Keep it TRUE to the live app (app.xyra.dev + the iPhone app). When a
// feature ships or changes, change it here too. Checked 2026-12-10 against
// the live web app bundle (connect steps, connectors, plans, invites, pages).

export const DOCS_FACTS = `
# xyra: facts for writing docs (only describe what's here)

## What it is
- xyra is one memory ("your brain") for every AI you use. You tell it about yourself once; Claude, ChatGPT, Gemini, Perplexity, Grok, Cursor, Claude Code and any MCP client read the same brain, and (if you allow it) add to it.
- Web app at app.xyra.dev (laptop). iPhone app in TestFlight beta (iPhone only). Sign-up happens on a laptop: a phone browser gets "send me the link" and finishes on the laptop.
- Laptop shortcuts: ⌘K finds anything; ⌘J opens xyra docked beside whatever you're on.

## The brain
- 8 folders (life areas): Health, Work, Finance, Personal, Goals, Learning, Social, Other.
- Three levels: folder → shelf → page. A shelf is a topic (never one person). A page is a named part of a shelf ("fundraising", "cs 101", "push day"). xyra makes a page on its own once 3 memories share it; you can make one by hand any time; at most 6 pages per shelf; page names up to 32 characters.
- A memory is one fact, under 280 characters. A note is text kept word for word (up to 20,000 characters) with up to 5 takeaways that become memories.
- Boards track things (rows). Templates: birthdays, climbing, content calendar, diet, finance, goals, habit, homework, hydration, jobs, journal, links, locations, meditation, movies, networking, notes, period, project, reading, receipts, run, schedule, shows, signal vs noise, sleep, tasks (to-do), weight, workouts, yoga. A passwords "vault" board lives on the phone only and is never shown to AIs.
- Organize: nest a shelf into another as a page, pull a page out to its own shelf, rename, merge, or move a shelf to another folder. By hand (shelf menu: rename, merge into…, make it a page of…, share with someone…, delete) or by asking xyra / a connected AI in chat. Undoable.
- Shared nodes ("xyra together"): a part of your brain kept with other people. Everyone in it, and the AI each of them uses (Claude, ChatGPT, xyra), can read it and add to it. Nodes live in worlds: one per group of people (you + roommates, a study group). World members see every node in it; a guest is added to one node ("add someone" → "add someone to just <node>") and sees only that node ("just this node").
- A node holds memories, pages (plans, lists, itineraries kept word for word; up to 12 per node) and boards shared into it, plus "activity": every add and edit by whom, with "undo" for 7 days (anyone in the node). A shared board stays its owner's board; everyone in the node sees its rows and can add, tick and edit them; the board's owner or the node's starter can "take it out of the node". Outside AIs see a node's memories and pages, not its boards (not yet). Laptop only (not in the phone app yet).
- Sharing COPIES: a shared shelf or area stays in your brain, with "shared in <node>" in its header. Anything anyone adds to a node is also saved in their own brain (the sharer: on the shelf the node came from; others: Other → a shelf named after the node). Editing your memory in your brain updates the node copy; editing your own line in the node updates your brain; someone else editing your line changes only the node. Forgetting in your brain takes it out of your nodes (undo brings it back); forgetting in a node never touches anyone's brain.
- Start: the Shared folder (the "shared" switch top right, or Shared in the rail) lists "your people" (one row per world), "not shared yet" and "have a link?". "+ share with someone" → "a world with someone new" → "with who?" (pick by xyra username; name a group of 2+) → "make it, invite …" (invite in their xyra chat) or "make it, then get a link". In a world, "+ new node". Shelf ··· → "share with someone…" (tick what goes in, pick who, "share as a node"); board ··· → "share with someone…"; area ··· → "share <area> with someone…" (ticked shelves become pages of one node; ticked boards come along, still the owner's). Every share asks "with who?": an existing world, "someone new…", or none (stays in "not shared yet").
- Invite: in a world, "invite" → by username or a link; one link = one person, valid 14 days; it starts a new person's brain; "another link" for the next. Up to 8 people per world (and per node). On a phone, a link emails them the link for their laptop. "have a link?" takes a pasted link.
- In xyra chat: "add X to our <node>" (says who can see it; "undo" takes it back). Per person, from the WORLD's ···: "my AIs can read and add here" and "text me when someone adds" (apply to all its nodes).
- Ending never deletes anything (everyone's words are already in their own brain): "leave…" (world ···; a guest leaves a node from its ···); "stop sharing, for everyone…" (world starter: each node goes back to whoever brought it, as "not shared yet"); on a node you brought: "take it out of <world>…" (stays yours, not shared yet; guests keep it), "move to another world…"; on your node that's not shared yet: "unshare…" (the node goes away).
- A free shared node holds 100 memories, its own count. If anyone in it is unlimited, it has no cap for everyone. The copies in your own brain count toward your personal 100, but never block adding to a node.

## Connecting an AI (Settings → agents & connectors, bottom left → "agents")
- Every connection is read-only or read + write, chosen when you connect. Every write an AI makes shows in "what they changed" with an undo; "undo all from <app>" exists. Passwords boards are never shown. Disconnect any time in Settings → agents.
- Claude (claude.ai and its phone app): the button opens Claude's "add custom connector" with xyra and the URL filled in → press Add → sign in to xyra and choose what Claude can do. Works in Claude's phone app too.
- ChatGPT (Plus or Pro): "connect to chatgpt" copies a message and opens a new ChatGPT chat → type @, pick plugin creator, paste the message and send → press "open your xyra plugin" (Safari may block the sign-in pop-up: click the windows icon in the address bar, or allow pop-ups for chatgpt.com) → sign in to xyra and choose what ChatGPT can do → type @xyra in a chat. The message: "Create a private plugin for Xyra, my personal brain. It's an existing remote MCP server: https://app.xyra.dev/api/mcp. Transport: streamable HTTP. Auth: OAuth sign-in (no API key). Connect to the existing server and its tools; don't rebuild them." ChatGPT's dots (Pro or Business) use whatever is connected to ChatGPT.
- Gemini (US personal Google accounts, on a computer; work and school accounts don't get custom apps): connected apps → custom apps → add one, paste the URL → sign in to xyra. Type @ to use it, on the phone too.
- Perplexity (Pro, Max or Enterprise, on the web): connectors → + custom connector → remote, name it xyra, paste the URL → tick the risk box, add → open the xyra card, + add connector, sign in. In a chat: + → connectors → xyra.
- Grok (web): connectors → new connector → custom, name it xyra, paste the URL, sign in. Grok bot (xAI's desktop or phone app): send it the message xyra copies, check the name and URL, press add it, authorize, sign in; it lands under settings → plugins, use it with @.
- Muse (Meta's, web, app or WhatsApp): paste the message xyra copies into a chat, tap add on the secure credentials card, sign in. Meta says it uses what Muse reads through connectors to improve its AI.
- Instinct (iMessage or WhatsApp): text it the message xyra copies, open the sign-in link it texts back, sign in; then text it "put this in my xyra".
- Claude Code, Cursor, Hermes and any MCP client: "connect an agent" makes a personal token (starts with xyra_pat_, shown once; tick "can write" to let it add). Claude Code: run the command xyra shows (claude mcp add --scope user --transport http xyra https://app.xyra.dev/api/mcp --header "Authorization: Bearer <token>"), then open a new session. Others: add an HTTP MCP server at https://app.xyra.dev/api/mcp with the header Authorization: Bearer <token>.
- First thing to try after connecting: ask your AI "send everything you know about me to xyra". It arrives in about a minute.
- "Make it automatic": paste xyra's standing rule into the AI's instructions (Claude: settings → instructions; ChatGPT: personalization → custom instructions; Gemini, Perplexity, Grok similar), and optionally add the xyra skill (Claude paid plans: upload; Gemini: SKILL.md).

## What a connected AI can do (MCP tools)
- Read: list folders/shelves, read any file (shelf, note, board), search by words (shared nodes included), list upcoming reminders.
- Write (write connections only): remember a fact, edit / move / forget a memory (forget is soft, restorable), import up to 50 memories at once (duplicates skipped), write / append to / edit / forget notes, log a board row or up to 50 rows, change / tick off (a habit: one day's check-in) / delete a board row by its id (a ticked or deleted row's reminder is cancelled; a new time moves it), set a one-off reminder at the user's local time (optionally on a row; xyra texts their phone then; if xyra doesn't know their time zone yet, the AI asks or passes it, never a guessed UTC), list and cancel upcoming reminders (repeating reminders are set in xyra chat, not by an outside AI), create a board (reuses one of the same kind), set a whole workout split on the Workouts board, organize shelves and pages, and offer a link to share a shelf (the user confirms in the app).
- Limits per connection: 20 writes a minute, 200 a day. Secret-looking text (passwords, keys) is refused.
- Endpoint: https://app.xyra.dev/api/mcp (streamable HTTP). OAuth for chat apps; Bearer token for coding agents.

## Connectors (things xyra pulls in)
- Google Calendar (two-way, turned on from the iPhone app), Apple Calendar (read, iPhone), Apple Health (read, iPhone).
- Oura, Whoop, Strava, Fitbit: through Apple Health (turn on Apple Health sharing in that app). xyra flags when a wearable stops sending sleep.
- Granola and Wispr Flow: meeting / dictation summaries go to Work → Meetings, action items onto To-Do.
- Canvas: paste your Canvas calendar feed link (Canvas → Calendar → Calendar Feed) on the web.
- Imports from the chat paperclip: a syllabus (web + phone) becomes classes and due dates; a workout plan and a photo of a planner page (phone).

## Plans
- Free: 100 memories. One memory = one fact, one board row, or every 280 characters of a note. Reading, editing, deleting and asking xyra never count. At the cap you can still read, edit and delete; only adding stops.
- Unlimited: $10 a month.
- Refer a friend: a friend who joins on your link starts with 200 memories; you get +200 once they've saved 10 memories (within 30 days), up to 10 friends. Settings → invite friends.

## Never write about
- Admin tools, internal metrics, partner or promo codes, other users, anything not listed above, or features "coming soon".
`.trim();
