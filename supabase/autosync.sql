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
