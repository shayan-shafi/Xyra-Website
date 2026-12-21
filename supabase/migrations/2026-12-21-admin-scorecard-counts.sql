-- Admin: scorecard numbers typed in by hand (Snapshot → Goals scorecard).
-- SITE Supabase project. Safe to run twice.
--
-- Most scorecard rows are read from the Funnel tab's loader. A few have no
-- source (direct outreach: people contacted 1:1 by DM or email), so the count
-- is typed in on the card and kept here. key = "<period start>:<row>", e.g.
-- "2026-12-22:outreach", so the next scorecard starts fresh.
-- Only the service role (server-side admin routes) reads or writes it.

create table if not exists public.admin_scorecard_counts (
  key         text primary key check (key ~ '^\d{4}-\d{2}-\d{2}:[a-z_]{1,40}$'),
  value       integer not null check (value between 0 and 1000000),
  updated_at  timestamptz not null default now()
);

alter table public.admin_scorecard_counts enable row level security;

revoke all on table public.admin_scorecard_counts from anon, authenticated;
grant all on table public.admin_scorecard_counts to service_role;
