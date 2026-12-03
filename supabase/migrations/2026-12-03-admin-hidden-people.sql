-- Admin: people hidden from stats (test accounts the address rule can't catch).
-- SITE Supabase project. Run by hand in the SQL editor; safe to run twice.
--
-- Every admin tab leaves these people out of its numbers, and Email Ops never
-- sends to them for real (src/lib/teamAccounts.ts isExcluded + src/lib/hiddenPeople.ts).
-- Until this runs, the admin treats the list as empty.
-- Only the service role (server-side admin routes) reads or writes it.

create table if not exists public.admin_hidden_people (
  email      text primary key check (email = lower(email)),
  user_id    text null,
  reason     text null,
  hidden_at  timestamptz not null default now()
);

create index if not exists admin_hidden_people_user_id_idx on public.admin_hidden_people (user_id);

alter table public.admin_hidden_people enable row level security;

-- No policies for anon/authenticated: with RLS on, only the service role
-- (which bypasses RLS) can touch the table.
revoke all on table public.admin_hidden_people from anon, authenticated;
grant all on table public.admin_hidden_people to service_role;
