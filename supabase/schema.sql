-- EISEN//OS — Supabase schema + per-user isolation.
-- Run this in your Supabase project: SQL Editor → New query → paste → Run.
--
-- Model: one row per user holding their whole app state as JSON. Isolation is
-- enforced by Row-Level Security below: every query is automatically constrained
-- to auth.uid(), so a signed-in user can only ever see or change THEIR OWN row.
-- This is server-side and cannot be bypassed from the browser.

create table if not exists public.user_state (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  state      jsonb not null,
  updated_at timestamptz not null default now()
);

-- Turn on Row-Level Security. With RLS on and no matching policy, access is denied
-- by default — so the policies below are the ONLY way in, and each is scoped to the
-- current user.
alter table public.user_state enable row level security;

-- A user may read only their own row.
drop policy if exists "read own state" on public.user_state;
create policy "read own state"
  on public.user_state for select
  using (auth.uid() = user_id);

-- A user may create only a row that belongs to them.
drop policy if exists "insert own state" on public.user_state;
create policy "insert own state"
  on public.user_state for insert
  with check (auth.uid() = user_id);

-- A user may update only their own row, and may not reassign it to someone else.
drop policy if exists "update own state" on public.user_state;
create policy "update own state"
  on public.user_state for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- A user may delete only their own row.
drop policy if exists "delete own state" on public.user_state;
create policy "delete own state"
  on public.user_state for delete
  using (auth.uid() = user_id);

-- Keep updated_at honest.
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists user_state_touch on public.user_state;
create trigger user_state_touch
  before update on public.user_state
  for each row execute function public.touch_updated_at();
