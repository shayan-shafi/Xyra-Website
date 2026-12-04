-- Admin Finance tab (xyra.dev/admin/finance): Brex spend + cash, synced daily.
-- SITE Supabase project. Run by hand in the SQL editor; safe to run twice.
--
-- src/lib/financeSync.ts fills these from Brex (read-only token), once a day
-- from /api/cron/finance-sync and on "Sync now". Until this runs, the tab shows
-- a setup card. Only the service role (server-side admin code) touches them.

-- Every settled Brex card + cash transaction, one row each (Brex id).
create table if not exists public.finance_transactions (
  id               text primary key,                 -- Brex transaction id
  source           text not null check (source in ('card', 'cash')),
  account_id       text null,                        -- cash account id (cash rows)
  brex_type        text null,                        -- PURCHASE, REFUND, CARD_COLLECTION, …
  posted_on        date not null,
  initiated_on     date null,
  amount_cents     bigint not null,                  -- as Brex sent it (signed)
  spend_cents      bigint not null,                  -- money out = positive, refunds/money in = negative
  currency         text not null default 'USD',
  description      text not null default '',
  merchant_raw     text null,                        -- card merchant descriptor
  mcc              text null,
  card_id          text null,
  expense_id       text null,
  vendor           text not null default '',         -- cleaned vendor name (rule or descriptor)
  category         text not null default 'Uncategorized',
  kind             text not null default 'opex' check (kind in ('cogs', 'opex', 'transfer', 'income')),
  category_locked  boolean not null default false,   -- set by hand in the admin: syncs and rules leave it alone
  raw              jsonb null,
  synced_at        timestamptz not null default now()
);

create index if not exists finance_transactions_posted_idx on public.finance_transactions (posted_on desc);
create index if not exists finance_transactions_vendor_idx on public.finance_transactions (vendor);

-- Vendor rules added from the admin ("apply to every <vendor> charge").
-- Checked before the built-in rules in src/lib/financeRules.ts.
create table if not exists public.finance_vendor_rules (
  id          bigserial primary key,
  pattern     text not null unique check (pattern = lower(pattern) and length(pattern) >= 2),
  vendor      text not null,
  category    text not null,
  created_at  timestamptz not null default now()
);

-- One balance per account per day (Chicago date of the sync).
create table if not exists public.finance_balances (
  day                date not null,
  account_id         text not null,
  kind               text not null check (kind in ('cash', 'card')),
  name               text not null default '',
  current_cents      bigint not null default 0,
  available_cents    bigint null,
  limit_cents        bigint null,
  currency           text not null default 'USD',
  primary key (day, account_id)
);

-- Sync log: the tab's "last synced" line and errors.
create table if not exists public.finance_sync_runs (
  id           bigserial primary key,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz null,
  trigger      text not null default 'cron',
  ok           boolean null,
  error        text null,
  fetched      integer not null default 0,
  upserted     integer not null default 0,
  since        date null
);

create index if not exists finance_sync_runs_started_idx on public.finance_sync_runs (started_at desc);

alter table public.finance_transactions enable row level security;
alter table public.finance_vendor_rules enable row level security;
alter table public.finance_balances enable row level security;
alter table public.finance_sync_runs enable row level security;

-- No policies: with RLS on, only the service role (which bypasses RLS) can read or write.
revoke all on table public.finance_transactions, public.finance_vendor_rules, public.finance_balances, public.finance_sync_runs from anon, authenticated;
grant all on table public.finance_transactions, public.finance_vendor_rules, public.finance_balances, public.finance_sync_runs to service_role;
grant usage, select on sequence public.finance_vendor_rules_id_seq, public.finance_sync_runs_id_seq to service_role;
