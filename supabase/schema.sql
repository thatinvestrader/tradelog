-- ─────────────────────────────────────────────────────────
-- TRADELOG — Supabase Schema
-- Run this in your Supabase SQL Editor:
-- Supabase Dashboard → SQL Editor → New Query → Paste → Run
-- ─────────────────────────────────────────────────────────

-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- Trades table
create table if not exists trades (
  id          uuid primary key default uuid_generate_v4(),
  user_id     uuid references auth.users(id) on delete cascade not null,
  symbol      text not null,
  side        text not null check (side in ('LONG', 'SHORT')),
  entry_price numeric(12, 4) not null,
  exit_price  numeric(12, 4) not null,
  quantity    numeric(12, 4) not null,
  date        date not null,
  notes       text default '',
  tags        text[] default '{}',
  created_at  timestamptz default now(),
  updated_at  timestamptz default now()
);

-- Auto-update updated_at
create or replace function handle_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger trades_updated_at
  before update on trades
  for each row execute procedure handle_updated_at();

-- Row Level Security — users can only see their own trades
alter table trades enable row level security;

create policy "Users can view own trades"
  on trades for select
  using (auth.uid() = user_id);

create policy "Users can insert own trades"
  on trades for insert
  with check (auth.uid() = user_id);

create policy "Users can update own trades"
  on trades for update
  using (auth.uid() = user_id);

create policy "Users can delete own trades"
  on trades for delete
  using (auth.uid() = user_id);

-- Index for fast queries
create index trades_user_id_idx on trades(user_id);
create index trades_date_idx on trades(date desc);
