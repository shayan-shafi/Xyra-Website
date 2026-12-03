-- Admin: which video (or post) each promo code was made for.
-- SITE Supabase project. Run by hand in the SQL editor; safe to run twice.
--
-- /admin/codes makes promo codes in the APP's promo_codes table. That table has
-- no place for "what it's for": its label is shown to the person who uses the
-- code ("a friend's code is on: 50 extra memories"), so the video can't go there.
-- This keeps the note on our side, keyed by the code. Until this runs, codes
-- are still made; the Codes tab just can't show their video.
-- Only the service role (server-side admin routes) reads or writes it.

create table if not exists public.admin_promo_code_notes (
  code        text primary key check (code ~ '^[A-Z0-9]{4,16}$'),
  video_slug  text null check (video_slug is null or video_slug ~ '^[a-z0-9][a-z0-9_.-]{0,63}$'),
  title       text null,
  created_at  timestamptz not null default now()
);

alter table public.admin_promo_code_notes enable row level security;

-- No policies for anon/authenticated: with RLS on, only the service role
-- (which bypasses RLS) can touch the table.
revoke all on table public.admin_promo_code_notes from anon, authenticated;
grant all on table public.admin_promo_code_notes to service_role;
