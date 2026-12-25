-- Email Ops: unsubscribe, bounces and spam reports.
-- SITE Supabase project. Run once by hand in the SQL editor; safe to run twice.
-- Run BEFORE deploying the code that reads it: until it exists, real sends are
-- refused (we can't tell who opted out).

-- Everyone who must not get marketing email. One row per address, kept even
-- after an account is deleted, or the opt-out would be forgotten.
create table if not exists public.email_optouts (
  email       text primary key check (email = lower(email)),
  reason      text not null check (reason in ('unsubscribed', 'complained', 'bounced', 'manual')),
  created_at  timestamptz not null default now()
);

-- What Resend told us (bounces and spam reports only). svix_id makes a repeated
-- delivery of the same webhook a no-op.
create table if not exists public.email_events (
  svix_id     text primary key,
  resend_id   text,
  email       text not null,
  type        text not null check (type in ('bounced', 'complained')),
  created_at  timestamptz not null default now()
);
create index if not exists email_events_resend_idx on public.email_events (resend_id);

-- Each logged email gets a random code for its unsubscribe link (no address in
-- the URL), and Resend's id so a bounce can be traced to its send.
alter table public.email_campaign_recipients add column if not exists unsub_token uuid not null default gen_random_uuid();
alter table public.email_campaign_recipients add column if not exists resend_id text;
create unique index if not exists email_campaign_recipients_unsub_idx on public.email_campaign_recipients (unsub_token);

alter table public.email_optouts enable row level security;
alter table public.email_events  enable row level security;
-- No policies: only the service role reads or writes these.
revoke all on table public.email_optouts, public.email_events from anon, authenticated;
grant all on table public.email_optouts, public.email_events to service_role;
