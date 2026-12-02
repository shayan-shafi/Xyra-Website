# xyra admin — overview

Eleven tabs under xyra.dev/admin, all built from one kit (`src/app/admin/_ui/`, live at `/admin/_kit`, rules in `SPEC.md`). Each tab answers one question. It opens with a header and its period, at most 4 KPI tiles, and a **Do this** band (at most 3 one-line actions, each with the number that triggered it, or one line saying nothing needs you). The main chart or table comes next, and the long tail sits under **Details**. Team and test accounts are left out everywhere by one rule (`src/lib/teamAccounts.ts`). A missing data source shows the same "… isn't connected" card on every tab.

## Tabs

- **Analytics**: is traffic turning into accounts, and from where? Period: 7d · 30d · 90d · All · Custom.
  - Tiles: Visitors · Accounts · Visit → account · Activated.
  - Do this:
    - paid source with visits and 0 accounts
    - traffic down 30%+ vs the previous period
    - many accounts with no source
    - people pressed Start but made no account
    - organic source with visitors and 0 accounts
    - high bounce, or few visitors read halfway down the page
    - double down on the best-converting source
- **Funnel**: where do people fall out between ad and paid? Period: 7d · 30d · 90d · All · Custom, plus a Team toggle.
  - Tiles: Visitors · Accounts · Activated · Paying.
  - Do this:
    - fix the biggest drop after Pressed Start
    - nudge new accounts with no AI connected
    - rework a creative with visits but 0 accounts
    - people saw the paywall but nobody checked out
- **Growth** (the old waitlist): who should we invite next?
  - Tiles: Waitlist · Applied · Invited · Waiting.
  - Do this:
    - invite applicants waiting over a week
    - review new applicants
    - invite top referrers
    - check entries whose status has drifted
- **Referrals**: are people bringing friends, and is any code broken? Period: 30d · 90d · All.
  - Tiles: Friends joined · Inviters · Promo & trial · Didn't apply.
  - Do this:
    - fix codes that didn't apply
    - give an inviter who is nearly out more invites
    - raise or retire a full shared code
    - thank the top inviter
- **Users**: who's using xyra, who's slipping, who needs a nudge? Period: 7d · 30d · 90d.
  - Tiles: New accounts · Activated · Active this week · Paying.
  - Do this:
    - paying users who have gone quiet
    - new users who skipped the tour and did nothing
    - new accounts with nothing made yet
    - unfinished checkouts
    - new users with no AI connected
    - trial users
- **Retention**: do new people come back, and what predicts it? Period: 30d · 60d · 90d · All · Custom.
  - Tiles: Back next day · Back in week 2 · Activated · Time to first action.
  - Do this:
    - next-day return fell
    - the newest cohort is under the week-2 average
    - many new people skip the tour
    - push the habit that predicts staying
- **Feedback**: who is waiting on us, and what do people want?
  - Tiles: Waiting on us · Open tickets · New this week · Most wanted.
  - Do this:
    - reply to testers who are waiting
    - triage bugs older than a week
    - name the most-wanted connector
- **Revenue**: is MRR growing, and is any payment in trouble? Period: 30d · 90d · 12m · All.
  - Tiles: MRR · Paying · Revenue · Net new MRR.
  - Do this:
    - past-due card
    - failed charges
    - a customer canceling
    - trials ending soon
    - recent churn
    - thank new subscribers
- **Email Ops** (a tool): send the right email to the right people, safely.
  - Tiles: Last send · Reachable · Didn't get it · Sending.
  - Do this:
    - pick people
    - fill missing fields
    - check recipients again after an edit
    - retry failed sends
    - send a waiting draft
  - The real send uses type-to-confirm; the server guards are unchanged.
- **Changelog**: what shipped, and did it move anything?
  - Tiles: Releases (7d) · Active / day · Last phone build · Phone backlog.
  - Do this:
    - ship a phone build
    - check a release after which active users fell
    - write missing release notes (never runs by itself)
- **Blog** (a tool): keep publishing and see what gets read.
  - Tiles: Published · Drafts · Views · Last post.
  - Do this:
    - publish something if the last post is 30+ days old
    - publish or discard stale drafts
    - promote a post nobody has read
  - Publish, unpublish, delete and discard all ask first.

## What needs to happen to go live

1. **Apply the SQL.** Nothing below has been applied yet.
   - App (xyrav2) migration `20261202120000_product_events_activation.sql`, from branches `cole/product-events` and `cole/first-run-events`. It creates `user_activation_v1`, which feeds the tour, first-action and D1/D7 data on the Funnel, Users and Retention tabs. Until it exists, those tabs fall back to inferred values (marked ≈) or show "Not live yet".
   - Website `supabase/migrations/2026-12-02-handoff-attribution.sql`, the phone → laptop handoff attribution.
   - Website `supabase/migrations/2026-12-02-analytics-first-touch.sql` (new). It adds the `admin_visitor_first_touch()` RPC and an index on `(visitor_id, created_at, id)`. Analytics works without it, using a slower fallback that gives the same numbers.
2. **Env vars for local runs.** Add `APP_SUPABASE_SERVICE_ROLE_KEY` (app-side data: accounts, activation, Users, Retention, Referrals, Feedback, and Changelog activity) and `STRIPE_ADMIN_KEY` (a read-only restricted key, for Revenue). Without them those tabs show their "isn't connected" state. Production already has both.
3. **Merge order:**
   1. Apply the app migration and merge the app branches (`cole/product-events`, then `cole/first-run-events`).
   2. Apply the two website SQL files.
   3. Merge `cole/admin-redesign` into the website.

   If `cole/attribution-v2` has not landed, merge it before `cole/admin-redesign`. The only expected conflict is `src/app/admin/users/data.ts`: keep the users-overview fields and attribution-v2's source model (see SPEC.md).
4. **After deploy**, open `/admin/_kit` and each tab once in light and dark.
