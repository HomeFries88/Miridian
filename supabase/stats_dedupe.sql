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
