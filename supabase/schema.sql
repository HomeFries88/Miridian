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


-- ────────────────────────────────────────────────────────────────────────────
-- Cross-device sync (no sign-in): one row per secret "sync code". Anyone with
-- the code can read/write that row, so codes must be long and random.
create table if not exists public.sync_states (
  code       text primary key,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.sync_states enable row level security;
drop policy if exists "sync select" on public.sync_states;
create policy "sync select" on public.sync_states for select using (true);
drop policy if exists "sync insert" on public.sync_states;
create policy "sync insert" on public.sync_states for insert with check (true);
drop policy if exists "sync update" on public.sync_states;
create policy "sync update" on public.sync_states for update using (true) with check (true);

-- ────────────────────────────────────────────────────────────────────────────
-- Presence: one row per open app, refreshed by a periodic heartbeat. The table
-- is fully locked (RLS on, no anon policies) — the app never touches it directly;
-- it goes through the heartbeat()/get_stats() SECURITY DEFINER functions below.
create table if not exists public.presence (
  session_id uuid primary key,
  seen_at    timestamptz not null default now()
);
alter table public.presence enable row level security;

-- Record this device as online. SECURITY DEFINER so anon can call it without any
-- table-level access to presence.
create or replace function public.heartbeat(p_session uuid)
returns void language sql security definer set search_path = public as $$
  insert into public.presence (session_id, seen_at) values (p_session, now())
  on conflict (session_id) do update set seen_at = now();
$$;
grant execute on function public.heartbeat(uuid) to anon, authenticated;

-- Aggregate community stats. SECURITY DEFINER so it can count across all rows,
-- but it returns ONLY counts — never any user's data.
create or replace function public.get_stats()
returns json language sql security definer set search_path = public as $$
  select json_build_object(
    'users',
      (select count(*) from public.user_state)
      + (select count(*) from public.sync_states),
    'assignments',
      coalesce((select sum(jsonb_array_length(state->'assignments')) from public.user_state
                where jsonb_typeof(state->'assignments') = 'array'), 0)
      + coalesce((select sum(jsonb_array_length(data->'assignments')) from public.sync_states
                where jsonb_typeof(data->'assignments') = 'array'), 0),
    'online',
      (select count(*) from public.presence where seen_at > now() - interval '45 seconds')
  );
$$;
grant execute on function public.get_stats() to anon, authenticated;


-- ────────────────────────────────────────────────────────────────────────────
-- Username/password sync accounts (no email, no OAuth). The table is fully locked
-- (RLS on, no policies); only the SECURITY DEFINER functions below touch it, and
-- passwords are bcrypt-hashed with pgcrypto — never stored in plain text.
create extension if not exists pgcrypto;

create table if not exists public.sync_accounts (
  username   text primary key,
  pass_hash  text not null,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.sync_accounts enable row level security;

-- Save: the first Save creates the account; after that the password must match.
create or replace function public.sync_login_save(p_user text, p_pass text, p_data jsonb)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare h text;
begin
  if length(coalesce(p_user, '')) < 3 or length(coalesce(p_pass, '')) < 6 then
    raise exception 'Username must be 3+ and password 6+ characters';
  end if;
  select pass_hash into h from public.sync_accounts where username = lower(p_user);
  if h is null then
    insert into public.sync_accounts (username, pass_hash, data, updated_at)
      values (lower(p_user), crypt(p_pass, gen_salt('bf')), p_data, now());
  elsif h = crypt(p_pass, h) then
    update public.sync_accounts set data = p_data, updated_at = now() where username = lower(p_user);
  else
    raise exception 'Wrong password for that username';
  end if;
end;
$$;
grant execute on function public.sync_login_save(text, text, jsonb) to anon, authenticated;

-- Load: verify the password, then return the stored data.
create or replace function public.sync_login_load(p_user text, p_pass text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare rec public.sync_accounts;
begin
  select * into rec from public.sync_accounts where username = lower(p_user);
  if rec.username is null then raise exception 'No account with that username'; end if;
  if rec.pass_hash <> crypt(p_pass, rec.pass_hash) then raise exception 'Wrong password for that username'; end if;
  return rec.data;
end;
$$;
grant execute on function public.sync_login_load(text, text) to anon, authenticated;

-- Count sync_accounts (the new username/password stores) in the community stats.
create or replace function public.get_stats()
returns json language sql security definer set search_path = public as $$
  select json_build_object(
    'users', (select count(*) from public.user_state) + (select count(*) from public.sync_accounts),
    'assignments',
      coalesce((select sum(jsonb_array_length(state->'assignments')) from public.user_state
                where jsonb_typeof(state->'assignments') = 'array'), 0)
      + coalesce((select sum(jsonb_array_length(data->'assignments')) from public.sync_accounts
                where jsonb_typeof(data->'assignments') = 'array'), 0),
    'online', (select count(*) from public.presence where seen_at > now() - interval '45 seconds')
  );
$$;


-- ────────────────────────────────────────────────────────────────────────────
-- Feature requests / feedback. Table locked (RLS on, no policies); read it in the
-- Supabase dashboard. Anyone can submit via the function below.
create table if not exists public.feedback (
  id         bigint generated always as identity primary key,
  message    text not null,
  from_user  text,
  created_at timestamptz not null default now()
);
alter table public.feedback enable row level security;

create or replace function public.submit_feedback(p_message text, p_from text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if length(coalesce(trim(p_message), '')) < 2 then
    raise exception 'Please write a bit more.';
  end if;
  insert into public.feedback (message, from_user)
    values (left(p_message, 4000), nullif(trim(p_from), ''));
end;
$$;
grant execute on function public.submit_feedback(text, text) to anon, authenticated;
