-- Admin: the experiment log (Tools → Experiments, /admin/experiments).
-- SITE Supabase project. Safe to run twice.
--
-- Every change made to hit a benchmark is written down before it ships, as one
-- sentence: "change X → expect step Y from A% to B%". When the check date
-- comes, the measured result goes on the same row, so a hit or a miss can be
-- traced to the change that was meant to cause it.
-- Only the service role (server-side admin routes) reads or writes it.

create table if not exists public.admin_experiments (
  id          uuid primary key default gen_random_uuid(),
  benchmark   text null check (benchmark is null or char_length(benchmark) between 1 and 160),
  -- The goals-scorecard KPI it's meant to move (src/lib/scorecard.ts ScoreKey), if any.
  goal        text null check (goal is null or goal ~ '^[a-z_]{1,40}$'),
  change      text not null check (char_length(change) between 1 and 400),
  step        text not null check (char_length(step) between 1 and 160),
  from_pct    numeric(5,1) not null check (from_pct between 0 and 100),
  to_pct      numeric(5,1) not null check (to_pct between 0 and 100 and to_pct <> from_pct),
  started_on  date not null default current_date,
  check_on    date null,
  result_pct  numeric(5,1) null check (result_pct is null or result_pct between 0 and 100),
  stopped     boolean not null default false,
  note        text null check (note is null or char_length(note) <= 2000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Added the same day, for tables made before it.
alter table public.admin_experiments add column if not exists goal text null check (goal is null or goal ~ '^[a-z_]{1,40}$');

create index if not exists admin_experiments_started_idx on public.admin_experiments (started_on desc, created_at desc);

alter table public.admin_experiments enable row level security;

-- No policies for anon/authenticated: with RLS on, only the service role
-- (which bypasses RLS) can touch the table.
revoke all on table public.admin_experiments from anon, authenticated;
grant all on table public.admin_experiments to service_role;
