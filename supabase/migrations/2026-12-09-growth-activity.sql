-- Admin: growth activity log (posts, DMs sent, DM replies, comments, ...).
-- SITE Supabase project. Run by hand in the SQL editor; safe to run twice.
--
-- One row = one person's count of one kind of thing on one channel on one
-- Chicago day, from one source: "Shayan sent 38 Instagram DMs on Dec 8 (by hand)".
-- Written by /admin/activity (source 'manual') and the token route
-- POST /api/activity-log (source 'review' = the daily Claude-in-Chrome review,
-- 'api' = a phone shortcut); read by /admin/activity and /admin/snapshot.
-- The unique key lets the daily review upsert the same day again without
-- doubling it. Until this runs, the admin shows a one-time setup notice.
-- Only the service role (server-side routes) reads or writes it.

create table if not exists public.growth_activity (
  id          uuid primary key default gen_random_uuid(),
  day         date not null,                                    -- America/Chicago calendar day
  person      text not null check (person = lower(person) and length(person) between 1 and 40), -- 'cole' | 'shayan' | free text
  channel     text not null check (channel in ('instagram','x','tiktok','linkedin','email','reddit','other')),
  kind        text not null check (kind in ('posts','dms_sent','dm_replies','comments','replies','follows','other')),
  count       integer not null default 0 check (count between 0 and 10000),
  note        text null check (note is null or length(note) <= 280),
  source      text not null default 'manual' check (source in ('manual','review','api')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint growth_activity_unique unique (day, person, channel, kind, source)
);

create index if not exists growth_activity_day_idx on public.growth_activity (day desc);

alter table public.growth_activity enable row level security;

-- No policies for anon/authenticated: with RLS on, only the service role
-- (which bypasses RLS) can touch the table.
revoke all on table public.growth_activity from anon, authenticated;
grant all on table public.growth_activity to service_role;
