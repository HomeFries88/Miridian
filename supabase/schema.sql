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


-- ────────────────────────────────────────────────────────────────────────────
-- Auto-sync (run once in Supabase → SQL Editor). Safe to re-run.
--
-- Each device signs in once with username + password and gets a random device
-- key (only its SHA-256 hash is stored here). Every save carries the version it
-- was based on, so a device that's behind can never silently overwrite newer data.
-- Tables stay fully locked (RLS on, no policies) — all access is via these functions.
-- ────────────────────────────────────────────────────────────────────────────
create extension if not exists pgcrypto;

alter table public.sync_accounts add column if not exists rev bigint not null default 0;

create table if not exists public.sync_sessions (
  token_hash text primary key,
  username   text not null references public.sync_accounts(username) on delete cascade,
  created_at timestamptz not null default now(),
  last_used  timestamptz not null default now()
);
alter table public.sync_sessions enable row level security;

-- Older app versions' "Save to cloud" now also bumps the version, so auto-syncing
-- devices notice those saves too.
create or replace function public.sync_login_save(p_user text, p_pass text, p_data jsonb)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare h text;
begin
  if length(coalesce(p_user, '')) < 3 or length(coalesce(p_pass, '')) < 6 then
    raise exception 'Username must be 3+ and password 6+ characters';
  end if;
  select pass_hash into h from public.sync_accounts where username = lower(p_user);
  if h is null then
    insert into public.sync_accounts (username, pass_hash, data, updated_at, rev)
      values (lower(p_user), crypt(p_pass, gen_salt('bf')), p_data, now(), 1);
  elsif h = crypt(p_pass, h) then
    update public.sync_accounts set data = p_data, updated_at = now(), rev = rev + 1 where username = lower(p_user);
  else
    raise exception 'Wrong password for that username';
  end if;
end;
$$;

-- Sign in (or create the account) → returns a device key. The password is never kept on the device.
create or replace function public.sync_signin(p_user text, p_pass text, p_create boolean)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare
  u   text := lower(trim(coalesce(p_user, '')));
  h   text;
  tok text;
begin
  if length(u) < 3 or length(coalesce(p_pass, '')) < 6 then
    raise exception 'Username must be 3+ and password 6+ characters';
  end if;
  select pass_hash into h from public.sync_accounts where username = u;
  if h is null then
    if not coalesce(p_create, false) then
      raise exception 'No account with that username — use Create account';
    end if;
    insert into public.sync_accounts (username, pass_hash, data, updated_at, rev)
      values (u, crypt(p_pass, gen_salt('bf')), '{}'::jsonb, now(), 0);
  elsif h <> crypt(p_pass, h) then
    if coalesce(p_create, false) then
      raise exception 'That username is taken — pick another, or Sign in';
    end if;
    raise exception 'Wrong password for that username';
  end if;
  tok := encode(gen_random_bytes(32), 'hex');
  insert into public.sync_sessions (token_hash, username) values (encode(digest(tok, 'sha256'), 'hex'), u);
  return json_build_object('token', tok, 'username', u);
end;
$$;

-- Internal: device key → username (or raise SIGNED_OUT).
create or replace function public.sync_session_user(p_token text)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare u text; th text := encode(digest(coalesce(p_token, ''), 'sha256'), 'hex');
begin
  select username into u from public.sync_sessions where token_hash = th;
  if u is null then raise exception 'SIGNED_OUT'; end if;
  update public.sync_sessions set last_used = now() where token_hash = th and last_used < now() - interval '1 hour';
  return u;
end;
$$;
revoke execute on function public.sync_session_user(text) from public, anon, authenticated;

-- Pull: returns the data only if it's newer than the version this device has.
create or replace function public.sync_pull(p_token text, p_since bigint)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare u text := public.sync_session_user(p_token); rec public.sync_accounts;
begin
  select * into rec from public.sync_accounts where username = u;
  if rec.rev > coalesce(p_since, -1) then
    return json_build_object('rev', rec.rev, 'data', rec.data);
  end if;
  return json_build_object('rev', rec.rev);
end;
$$;

-- Push: saves only if nobody else saved since this device's version (p_base).
create or replace function public.sync_push(p_token text, p_data jsonb, p_base bigint)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare u text := public.sync_session_user(p_token); r bigint;
begin
  if pg_column_size(p_data) > 2000000 then raise exception 'Your data is too large to sync (over 2 MB)'; end if;
  update public.sync_accounts set data = p_data, rev = rev + 1, updated_at = now()
    where username = u and rev = p_base
    returning rev into r;
  if r is null then
    select rev into r from public.sync_accounts where username = u;
    return json_build_object('ok', false, 'rev', r);
  end if;
  return json_build_object('ok', true, 'rev', r);
end;
$$;

-- Sign out: forget this device's key.
create or replace function public.sync_signout(p_token text)
returns void language sql security definer set search_path = public, extensions as $$
  delete from public.sync_sessions where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex');
$$;

grant execute on function public.sync_signin(text, text, boolean) to anon, authenticated;
grant execute on function public.sync_pull(text, bigint)          to anon, authenticated;
grant execute on function public.sync_push(text, jsonb, bigint)   to anon, authenticated;
grant execute on function public.sync_signout(text)               to anon, authenticated;


-- ────────────────────────────────────────────────────────────────────────────
-- Community stats without double counting (run once in Supabase → SQL Editor).
-- Safe to re-run.
--
-- One person's data can live in two places: their Google account (user_state) and
-- their username auto-sync account (sync_accounts) — or in a couple of username
-- accounts. Every assignment has a unique id, so:
--   • assignments = distinct assignment ids across everything, minus samples;
--   • people      = groups of accounts that share any assignment (one group = one
--                   person); accounts with no assignments at all aren't counted.
-- Still returns only counts — never anyone's data.
-- ────────────────────────────────────────────────────────────────────────────
create or replace function public.get_stats()
returns json language sql security definer set search_path = public as $$
  with recursive
  items as (  -- (account, assignment id) for every stored assignment
    select 'g:' || s.user_id::text as owner, a->>'id' as aid
      from public.user_state s,
           jsonb_array_elements(case when jsonb_typeof(s.state->'assignments') = 'array' then s.state->'assignments' else '[]'::jsonb end) a
    union
    select 'u:' || sa.username, a->>'id'
      from public.sync_accounts sa,
           jsonb_array_elements(case when jsonb_typeof(sa.data->'assignments') = 'array' then sa.data->'assignments' else '[]'::jsonb end) a
  ),
  owners as (select distinct owner from items where aid is not null),
  links as (  -- two accounts holding the same assignment belong to the same person
    select distinct x.owner as a, y.owner as b
      from items x join items y on x.aid = y.aid and x.owner <> y.owner
  ),
  reach(owner, other) as (  -- everyone reachable through shared assignments
    select owner, owner from owners
    union
    select r.owner, l.b from reach r join links l on l.a = r.other
  ),
  people as (select owner, min(other) as person from reach group by owner)
  select json_build_object(
    'users', (select count(distinct person) from people),
    'assignments', (select count(distinct aid) from items where aid is not null and aid not like 'sample-%'),
    'online', (select count(*) from public.presence where seen_at > now() - interval '45 seconds')
  );
$$;
grant execute on function public.get_stats() to anon, authenticated;
