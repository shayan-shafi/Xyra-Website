-- Outreach cold vs warm + signups, and the frozen KPI baseline.
-- SITE Supabase project. Run by hand in the SQL editor; safe to run twice.
--
-- 1. growth_activity gets an audience ('cold' | 'warm' | 'unknown') for
--    outreach rows (DMs sent, DM replies, signups) and a new kind 'signups'
--    (people who signed up from outreach, matched by the Claude-in-Chrome
--    review). The unique key now includes audience, so a day can hold a cold
--    and a warm count for the same channel. Existing rows become 'unknown'.
-- 2. kpi_baseline holds the Snapshot's baseline: the KPIs of one fixed window
--    (Mon Dec 14 – Sun Dec 20, 2026), frozen once. Written by /admin/snapshot the first time
--    it loads after that window ends; never changed after.

alter table public.growth_activity
  add column if not exists audience text not null default 'unknown';

do $$ begin
  alter table public.growth_activity
    add constraint growth_activity_audience_check check (audience in ('unknown','cold','warm'));
exception when duplicate_object then null; end $$;

alter table public.growth_activity drop constraint if exists growth_activity_kind_check;
alter table public.growth_activity
  add constraint growth_activity_kind_check
  check (kind in ('posts','dms_sent','dm_replies','signups','comments','replies','follows','other'));

alter table public.growth_activity drop constraint if exists growth_activity_unique;
alter table public.growth_activity
  add constraint growth_activity_unique unique (day, person, channel, kind, audience, source);

create table if not exists public.kpi_baseline (
  id         text primary key,                 -- 'main'
  from_day   date not null,                    -- America/Chicago, inclusive
  to_day     date not null,                    -- exclusive
  kpis       jsonb not null,                   -- { key: number | null }
  frozen_at  timestamptz not null default now()
);

alter table public.kpi_baseline enable row level security;
revoke all on table public.kpi_baseline from anon, authenticated;
grant all on table public.kpi_baseline to service_role;
