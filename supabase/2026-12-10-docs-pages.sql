-- docs.xyra.dev pages (2026-12-10). Guides, "who are you?" persona hubs and
-- use cases, edited in /admin/docs and served at docs.xyra.dev. Same access
-- rule as blog_posts: anon reads PUBLISHED rows only; every write goes through
-- the service-role key (the admin Docs tab).
-- Run in the SITE Supabase (axeivmejklqurlzbmzry). Idempotent.

create table if not exists public.docs_pages (
  id          bigserial primary key,
  slug        text not null unique,                 -- path on docs.xyra.dev, '/' allowed: 'connect/claude'
  kind        text not null default 'guide',        -- 'guide' | 'use_case' | 'persona'
  section     text not null default 'get started',  -- sidebar group
  personas    text[] not null default '{}',         -- 'student' | 'working' | 'building' | 'everyone'
  title       text not null,
  summary     text,                                 -- one line: cards, search, meta description
  body_md     text not null default '',             -- Markdown source
  position    integer not null default 100,         -- order inside its section
  status      text not null default 'draft',        -- 'draft' | 'published'
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint docs_pages_kind_check check (kind in ('guide', 'use_case', 'persona')),
  constraint docs_pages_status_check check (status in ('draft', 'published')),
  constraint docs_pages_slug_check check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*(/[a-z0-9]+(-[a-z0-9]+)*)*$')
);

create index if not exists docs_pages_published_idx on public.docs_pages (status, section, position);
create index if not exists docs_pages_personas_idx on public.docs_pages using gin (personas);

alter table public.docs_pages enable row level security;

drop policy if exists "anon reads published docs" on public.docs_pages;
create policy "anon reads published docs" on public.docs_pages
  for select to anon
  using (status = 'published');

create or replace function public.set_docs_pages_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_docs_pages_updated_at on public.docs_pages;
create trigger trg_docs_pages_updated_at
  before update on public.docs_pages
  for each row execute function public.set_docs_pages_updated_at();
