-- "send it to my laptop" carries an invite code (2026-12-02). A phone that opens
-- xyra.dev/invite/<CODE> (the QUWA Labs flyer QR) gets the email form instead of
-- sign-up; the code rides on the handoff row so the emailed link opens
-- app.xyra.dev/create-account?invite=<CODE> and the bonus memories still land.
-- Run in the SITE Supabase (axeivmejklqurlzbmzry). Idempotent.

alter table public.handoff_requests add column if not exists invite_code text;
create index if not exists handoff_requests_invite_code_idx on public.handoff_requests (invite_code) where invite_code is not null;
