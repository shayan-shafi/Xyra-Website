# Daily activity review (Claude in Chrome)

A short, read-only pass over yesterday's Instagram and X activity, run by
Claude in Chrome inside a founder's own logged-in browser. It counts what that
founder did and POSTs the counts to `/api/activity-log`. The counts show up on
`/admin/activity` and in the Snapshot ("what we did this week").

Logging by hand on `/admin/activity` works just as well. If both happen for the
same day, person, channel and kind, the admin counts the larger number once
(it does not add them).

## Ground rules (put these in the prompt)

- **Read only.** Never click anything that sends, posts, likes, follows,
  comments, replies, reacts, marks as read, accepts a message request or
  changes a setting. Scroll, open pages and read; that's all. If a page asks
  for a login, a captcha or a confirmation, stop and say so.
- **Counts only.** Record numbers. Never copy message text, comment text,
  usernames, display names or anything else about other people into the
  report, the POST body or the note. A note may say something like
  "counted from the inbox list; 3 threads unclear".
- **Your own account only.** Each founder's DMs live in their own account.
  Cole's browser reports `person: "cole"`; Shayan runs the same review in his
  own Chrome (`person: "shayan"`) or logs by hand on `/admin/activity`. Never
  log one founder's numbers under the other's name.
- **One day, Chicago time.** "Yesterday" means the calendar day in
  America/Chicago. Instagram and X show relative times ("5h", "1d") or the
  browser's local time; when an item sits right at the day's edge and you
  can't tell, leave it out and mention it in the note.
- If a count can't be read with confidence, skip that row rather than guess.

## Where to look

Replace `<handle>` with the founder's own handle.

### Instagram (instagram.com, desktop)

| Kind | Where | How to count |
| --- | --- | --- |
| `posts` | Profile grid: `https://www.instagram.com/<handle>/` (and the Reels tab `https://www.instagram.com/<handle>/reels/`) | Open each recent post; the date is under it (hover the relative time for the full date). Count posts and reels published yesterday. Stories are not counted. |
| `dms_sent` | Inbox: `https://www.instagram.com/direct/inbox/` | Count the threads where the founder sent at least one message yesterday (one per thread, not per message). Open a thread only to read the day separators and who sent the last messages; don't type anything. Also check "Requests" only by looking, never accepting. |
| `dm_replies` | Same inbox | Count the threads where the other person sent a message yesterday **in reply to** an earlier message from the founder. Opening a thread can mark it as read, so prefer the inbox list when it already shows enough. |
| `comments` | Your activity, Comments: `https://www.instagram.com/your_activity/interactions/comments/` (or profile, More (☰) → Your activity → Interactions → Comments) | Comments the founder left on other people's posts yesterday. The page can sort newest first and filter by date. |
| `replies` | Your own recent posts | Replies the founder wrote under comments on their own posts yesterday. Skip when it's slow; it's usually small. |
| `follows` | Optional. Your activity has no reliable follows-by-day list; leave it out unless it's obvious. | |

Likes (`https://www.instagram.com/your_activity/interactions/likes/`) are not
tracked; don't log them.

### X (x.com)

| Kind | Where | How to count |
| --- | --- | --- |
| `posts` | `https://x.com/<handle>` (Posts tab), or search `from:<handle> -filter:replies since:YYYY-MM-DD until:YYYY-MM-DD` at `https://x.com/search?q=...&f=live` | Original posts and quote posts from yesterday. Reposts don't count. |
| `replies` | `https://x.com/<handle>/with_replies`, or search `from:<handle> filter:replies since:YYYY-MM-DD until:YYYY-MM-DD` with `&f=live` | Replies the founder wrote on other people's posts yesterday. X search dates are UTC, so check the edges of the day against the post times. |
| `dms_sent` / `dm_replies` | `https://x.com/messages` | Same rules as Instagram: threads with a message sent yesterday, threads where someone replied yesterday. |

For the search links, `until:` is exclusive, so yesterday = `since:` yesterday
and `until:` today, e.g. `from:<handle> since:2026-12-08 until:2026-12-09`.

### Others (only if the founder asks)

- LinkedIn: `https://www.linkedin.com/in/<handle>/recent-activity/all/` (posts),
  `.../recent-activity/comments/` (comments).
- Reddit: `https://www.reddit.com/user/<handle>/submitted/` (posts),
  `https://www.reddit.com/user/<handle>/comments/` (comments).
- TikTok: the profile grid `https://www.tiktok.com/@<handle>` (posts).

## Outreach: cold vs warm, and signups (2026-12-21)

DMs and emails are counted twice, once per audience: send one `dms_sent` row
with `"audience": "cold"` and another with `"audience": "warm"` (likewise for
`dm_replies` and `signups`). The Snapshot shows reply rate and signup rate for
each, plus a per-channel table.

- **Cold**: the person didn't know Xyra or the founder before this message
  (found from a post, a comment, a search, a lead list).
- **Warm**: they knew the founder or Xyra already, or asked first (friends,
  past users, people who commented "send it" or DMed in, intros).
- Decide per thread from what's visible in it (earlier messages, a mutual
  follow, them messaging first). If you can't tell, count it as cold and say
  how many were unclear in the note.

`signups`: people from outreach who made a Xyra account. Match them by
context clues: a name, photo, handle or company in the DM thread that matches
a new account on `/admin/users` (newest first) or `/admin/funnel` → Latest
accounts. Count a match only when you're confident; mention unclear ones in the
note. Log each signup on the day the account was made, under the channel and
audience of the thread it came from. The no-names rule still holds: the POST
and the note carry counts only, never who matched.

## Sending the counts

No token is needed for the usual setups:

- **Claude in Chrome**: open https://xyra.dev/admin/activity in the founder's
  logged-in Chrome and use Quick add (pick Who, Where, What, Cold/Warm,
  count, day). It saves through the admin login.
- **Claude Code on the founder's PC**: write the rows straight into the site
  Supabase table `growth_activity` with the service key from the Xyra-Website
  `.env.local` (upsert on `day,person,channel,kind,audience,source`, source
  `"review"`).

The token route below is only for something with no admin login, like a phone
shortcut.

### Token route (optional)

`POST https://xyra.dev/api/activity-log` with the header
`Authorization: Bearer <ACTIVITY_LOG_TOKEN>`. The token is set in Vercel (site
project, Production) and given to the founder privately; never paste it into a
page or a shared doc.

Body: `{ "mode": "set", "rows": [ ... ] }`. Each row:

| Field | Value |
| --- | --- |
| `day` | `YYYY-MM-DD`, the Chicago day counted (yesterday) |
| `person` | `"cole"` or `"shayan"` (lowercase) |
| `channel` | `instagram`, `x`, `tiktok`, `linkedin`, `email`, `reddit`, `other` |
| `kind` | `posts`, `dms_sent`, `dm_replies`, `signups`, `comments`, `replies`, `follows`, `other` |
| `audience` | for `dms_sent`, `dm_replies`, `signups` only: `"cold"` or `"warm"` (see below). Ignored on other kinds. |
| `count` | whole number, 0 to 10000 |
| `source` | `"review"` for this review (`"api"` for a phone shortcut) |
| `note` | optional, at most 280 characters, no names or message text |

`mode: "set"` makes each count exactly that number, so running the review twice
for the same day never doubles it. Send a row with `count: 0` when the founder
did none of something; that's useful in the update too. Up to 100 rows per
request.

```bash
curl -X POST https://xyra.dev/api/activity-log \
  -H "Authorization: Bearer $ACTIVITY_LOG_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "mode": "set",
    "rows": [
      { "day": "2026-12-08", "person": "cole", "channel": "instagram", "kind": "posts",      "count": 1,  "source": "review" },
      { "day": "2026-12-08", "person": "cole", "channel": "instagram", "kind": "dms_sent",   "audience": "cold", "count": 30, "source": "review" },
      { "day": "2026-12-08", "person": "cole", "channel": "instagram", "kind": "dms_sent",   "audience": "warm", "count": 8,  "source": "review" },
      { "day": "2026-12-08", "person": "cole", "channel": "instagram", "kind": "dm_replies", "audience": "cold", "count": 3,  "source": "review" },
      { "day": "2026-12-08", "person": "cole", "channel": "instagram", "kind": "dm_replies", "audience": "warm", "count": 6,  "source": "review" },
      { "day": "2026-12-08", "person": "cole", "channel": "instagram", "kind": "signups",    "audience": "warm", "count": 1,  "source": "review" },
      { "day": "2026-12-08", "person": "cole", "channel": "instagram", "kind": "comments",   "count": 12, "source": "review" },
      { "day": "2026-12-08", "person": "cole", "channel": "x",         "kind": "posts",      "count": 2,  "source": "review" },
      { "day": "2026-12-08", "person": "cole", "channel": "x",         "kind": "replies",    "count": 7,  "source": "review",
        "note": "2 replies right at midnight left out" }
    ]
  }'
```

From the browser (Claude in Chrome's JavaScript tool, on any xyra.dev tab so
it's same-origin):

```js
await fetch("/api/activity-log", {
  method: "POST",
  headers: { "Content-Type": "application/json", Authorization: "Bearer " + TOKEN },
  body: JSON.stringify({ mode: "set", rows: [
    { day: "2026-12-08", person: "cole", channel: "instagram", kind: "dms_sent", count: 38, source: "review" },
  ] }),
}).then((r) => r.json());
```

Answers:

- `200 { ok: true, saved: 6, rows: [...] }`: saved; the rows echo back.
- `400 { error: "Row 2: count must be a whole number from 0 to 10000." }`: fix that row, resend all.
- `401`: wrong token, or `ACTIVITY_LOG_TOKEN` isn't set on the server.
- `503 { setupNeeded: true }`: the table isn't there yet; run
  `supabase/migrations/2026-12-09-growth-activity.sql` in the site Supabase
  project (and `2026-12-21-outreach-audience-and-baseline.sql` for cold/warm
  and signups).

A phone shortcut ("I just sent 5 DMs") sends one row with `"source": "api"`
and `"mode": "add"`; `day` can be left out (today, Chicago) and the 5 is added
to today's count instead of replacing it.

## The prompt

> Using my logged-in Chrome, count my activity for yesterday (America/Chicago)
> on Instagram (@<handle>) and X (@<handle>) following docs/activity-review.md.
> Split DMs sent and replies into cold and warm, and match any new accounts
> to my outreach threads to count signups.
> Read only: don't click anything that sends, likes, follows, comments or
> accepts, and don't open message requests. Record counts only, never message
> text or anyone's name. Then show me the rows and, after I say OK, POST them
> to https://xyra.dev/api/activity-log with mode "set", person "<cole|shayan>",
> source "review", using the token I give you.

Keeping the "show me, then POST" step means a founder glances at the numbers
before they land; drop it once the counts have been right for a week.
