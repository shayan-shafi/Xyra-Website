// What xyra does today, for the admin Docs tab's "draft with AI" button: the
// draft may only describe what's written here, so it never invents a feature.
// Keep it TRUE to the live app (app.xyra.dev + the iPhone app). When a
// feature ships or changes, change it here too. Checked 2026-12-24 against
// the live web app bundle (connect steps, connectors, plans, invites, pages).

export const DOCS_FACTS = `
# xyra: facts for writing docs (only describe what's here)

## What it is
- xyra is one memory ("your brain") for every AI you use. You tell it about yourself once; Claude, ChatGPT, Gemini, Perplexity, Grok, Cursor, Claude Code and any MCP client read the same brain, and (if you allow it) add to it.
- Web app at app.xyra.dev (laptop). iPhone app in TestFlight beta (iPhone only). Sign-up happens on a laptop: a phone browser gets "send me the link" and finishes on the laptop.
- Laptop shortcuts: ⌘K finds anything; ⌘J opens xyra docked beside whatever you're on.
- ⌘K reads plain sentences: days, kinds (meeting, note, memory, board) and people ("meeting on december 22nd").
- Voice mode (laptop web only, best in Chrome): press "voice" at the top of the brain. Opens, closes, spins, zooms, scrolls, searches, types and presses buttons by name or number; deleting, sending, sharing or paying asks yes or no first. No dragging by voice.

## The brain
- 8 folders (life areas): Health, Work, Finance, Personal, Goals, Learning, Social, Other (the catch-all). Plus up to 12 folders of your own ("music", "side projects"): the brain's "+" → "+ new category", or ask "move guitar to a new folder called music". Names: letters and numbers, up to 24 characters. xyra and connected AIs file into your own folders but never make one unless asked (outside AIs see them as /side-projects/).
- The round "+" at the bottom of the brain adds where you are: nothing open → a new node (pick the folder); a folder → a new node there; a shelf or page → a new page on it; the shared brain → a new shared node; a person there → a new shared node with them.
- xyra's chat knows what you have open (folder, shelf, person, shared node) and answers about it ("what's in here?").
- Three levels: folder → shelf → page. A shelf is a topic (never one person). A page is a named part of a shelf ("fundraising", "cs 101", "push day"). xyra makes a page on its own once 3 memories share it; you can make one by hand any time; at most 6 pages per shelf; page names up to 32 characters.
- A memory is one fact, under 280 characters. A note is text kept word for word (up to 20,000 characters) with up to 5 takeaways that become memories.
- Boards track things (rows). Templates: birthdays, climbing, content calendar, diet, finance, goals, habit, homework, hydration, jobs, journal, links, locations, meditation, movies, networking, notes, period, project, reading, receipts, run, schedule, shows, signal vs noise, sleep, tasks (to-do), weight, workouts, yoga. A passwords "vault" board lives on the phone only and is never shown to AIs.
- Organize: nest a shelf into another as a page, pull a page out to its own shelf, rename, merge, or move a shelf to another folder (your own folders included; asking for a new folder by name makes it first). By hand (shelf menu: rename, merge into…, make it a page of…, share with someone…, delete) or by asking xyra / a connected AI in chat. Undoable.
- Shared nodes ("xyra together"): a part of your brain kept with other people. Everyone in it, and the AI each of them uses (Claude, ChatGPT, xyra), can read it and add to it; nothing else in anyone's brain is shared. A node holds memories, pages (plans, lists, itineraries kept word for word; up to 12 per node) and boards shared into it, plus "what changed" with undo (board changes included). A shared board stays its owner's board; everyone in the node sees its rows and can add, tick and edit them; the board's owner or the node's starter can "take it out of the node" any time. Outside AIs see a node's memories and pages, not its boards (not yet). Nodes are laptop only (not on the phone yet).
- The shared brain ("shared" at the top right of the brain): you in the middle, the people you share with around you by name; click a person for the nodes you keep with them. A node's "+ new page" adds a page.
- Sharing copies: what you share stays in your own brain too; what anyone adds to a node is also saved in their own brain.
- Make one on a laptop: Shared folder → "+ new shared node" (name + "with who?"), or the shared brain's "+", or a shelf's "share…" (ticked memories are copied into the node), or a board's ··· → "share with someone…" (a new node named after it, or an existing one), or an area's ··· → "share <area> with someone…" (e.g. "share work with someone…": ticked shelves become pages of one node, copied in; ticked boards come along, still the owner's). "with who?" takes a world you already have, someone new (their xyra username → invite in their xyra chat, or their email → invite in their inbox with a link that starts their brain), "just copy a link", or "nobody yet" (stays in "not shared yet"). Until they join it shows "invite sent, waiting on them"; if an email can't send, the link is copied instead. One link = one person; up to 8 people per world. Invites to you wait in the Shared folder under "waiting on you" (join / not now). New people sign up through the link; on a phone it emails them the link for their laptop. "have a link?" in the Shared folder takes a pasted link.
- In xyra chat: "add X to our <node>" (says who can see it; "undo" takes it back). Per person, from the node's menu: "my AIs: on/off", "texts: on/off" (a text when someone else adds), leave; the starter can close it.
- A free shared node holds 100 memories, its own count (never uses your personal memories). If anyone in it is unlimited, it has no cap for everyone.

## Connecting an AI ("agents & connectors" at the bottom left of the web app, its own page, not inside Settings → "connect an ai")
- Pick an AI, press "connect": it opens in a window beside xyra, with the steps in xyra. Started from xyra, claude, chatgpt, gemini, grok and perplexity connect with read + write by themselves ("stop" on that screen lets you choose; untick "let it write too" for read only). A connected AI's box has: "bring over what it knows" → start; "save on its own" → turn on; "xyra skill"; reconnect; disconnect.
- Every connection is read-only or read + write. Every write an AI makes shows in "what they changed" with an undo; "undo all from <app>" exists. Passwords boards are never shown. Disconnect any time in agents & connectors.
- Claude (claude.ai and its phone app): opens Claude's add box with xyra and the URL filled in → add → connect. If it isn't filled in: add → add custom connector → paste the URL → continue → add → connect. On team or enterprise plans only an owner can add it.
- ChatGPT: opens on plugins → add → add custom mcp server → name it xyra, paste the URL (copied) → tick the box → create as a plugin → sign in to xyra. Type @xyra in a chat. Safari may block the sign-in pop-up. ChatGPT's dots (Pro or Business) use whatever is connected to ChatGPT.
- Gemini (US personal Google accounts, on a computer; no work or school accounts): opens with the URL filled in → next → sign in to xyra. Google hasn't reviewed xyra. Type @xyra to use it, on the phone too.
- Perplexity (Pro, Max or Enterprise, on the web): plugins → add custom (top right) → add mcp connector → remote, name it xyra, paste the URL → tick the box → add as plugin → connect. In a chat: + → use a plugin.
- Grok (web): + in the message box → add connector → at the very bottom, add a custom connector → name it xyra, paste the server URL, headers empty → add mcp → sign in. Grok bot (xAI's desktop or phone app): send it the message xyra copies, check the name and URL, press add it, authorize, sign in; it lands under settings → plugins, use it with @.
- Muse (Meta's, web, app or WhatsApp): paste the message xyra copies into a chat, tap add on the secure credentials card, sign in. Meta says it uses what Muse reads through connectors to improve its AI.
- Instinct (iMessage or WhatsApp): text it the message xyra copies, open the sign-in link it texts back, sign in; then text it "put this in my xyra".
- Claude Code, Cursor, Codex, Hermes, VS Code, Goose, LM Studio ("claude code, cursor, hermes" in the list): a button or one terminal line adds xyra, then sign in through the browser, no token. Claude Code: claude mcp add --scope user --transport http xyra https://app.xyra.dev/api/mcp, then /mcp → xyra → sign in. Anything else: "make a token" (starts with xyra_pat_, shown once; tick "can write" to let it save) and send it as Authorization: Bearer <token>.
- First thing to try after connecting: ask your AI "send everything you know about me to xyra". It arrives in about a minute.
- "Save on its own" → turn on: copies a standing rule and opens that AI's settings to paste it (Claude: settings → your claude → instructions; ChatGPT: personalization → custom instructions; Gemini: personal intelligence → instructions for gemini → add → submit; Perplexity: personalization; Grok: customize → custom; Muse: send it as a message). Then "i saved it" in xyra. The xyra skill is optional (Claude paid plans and Gemini: download then upload; Grok: a form).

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

## Upload files (web, laptop)
- "Upload files" at the bottom left, or drag files anywhere onto xyra: ChatGPT and Claude export zips as they are, Gemini (Google Takeout, JSON), Notion (markdown & csv export), an Obsidian vault ("pick a folder"), PDF, Word, markdown, text, CSV, HTML. Any size. Keep the tab open while it sends, then it can be closed.
- xyra keeps what matters as memories (up to 150 per upload) and notes on your shelves, shows the list when done, with an undo. All the text is searchable: in xyra's chat, by connected AIs (xyra_search), and with "ask your files something".
- Kept memories and notes count toward the plan. File text has its own room: 5 million characters free, 40 million unlimited. Only text is sent, minus passwords and card numbers xyra spots. Deleting a file leaves what was kept from it.

## Plans
- Free: 100 memories. One memory = one fact, one board row, or every 280 characters of a note. Reading, editing, deleting and asking xyra never count. At the cap you can still read, edit and delete; only adding stops.
- Unlimited: $10 a month.
- Refer a friend: a friend who joins on your link starts with 200 memories; you get +200 once they've saved 10 memories (within 30 days), up to 10 friends. Settings → invite friends.

## Never write about
- Admin tools, internal metrics, partner or promo codes, other users, anything not listed above, or features "coming soon".
`.trim();
