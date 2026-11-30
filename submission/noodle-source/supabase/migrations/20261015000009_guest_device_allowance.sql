-- Guests on one device share one allowance.
--
-- A guest is an anonymous account, and a private window, cleared site data or a script can make a new one at any
-- time. Counting the AI allowance per account let each new guest start again from zero.
-- Guests are now counted together with every other guest seen on the same device (the hashes note_device() keeps,
-- or, for a guest that never noted one, the IP address and browser of its first session). Google accounts still
-- count on their own: making another one is real effort, and linking Google to a guest gives it its own allowance.
--
-- Two students with the same laptop, browser and network can land on the same hash and share a guest allowance.
-- Signing in with Google gives each of them their own.

-- The account plus every guest that shares a device with it, when the account is a guest. Only the server's
-- functions call this, since it hands out other players' ids.
create or replace function public.allowance_pool(p_user uuid)
returns uuid[]
language sql
stable
security definer set search_path = public
as $$
  with guest as (
    select u.id from auth.users u where coalesce(u.is_anonymous, false)
  ),
  keys as (
    select d.user_id, d.device as key
    from public.devices d
    join guest g on g.id = d.user_id
    union all
    select g.id, 'session:' || host(s.ip) || ' ' || coalesce(s.user_agent, '')
    from guest g
    join lateral (
      select s.ip, s.user_agent from auth.sessions s where s.user_id = g.id order by s.created_at limit 1
    ) s on true
    where not exists (select 1 from public.devices d where d.user_id = g.id)
  )
  select array(
    select p_user
    union
    select other.user_id
    from keys mine
    join keys other on other.key = mine.key
    where mine.user_id = p_user
  );
$$;

revoke all on function public.allowance_pool(uuid) from public, anon, authenticated;

-- The allowance check, now over the whole pool. The account's own reset and limit apply to all of it, so an admin
-- reset still gives that player a fresh month. 'guest' and 'shared' let the server word its refusal.
create or replace function public.ai_user_budget(p_user uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  with pool as (
    select unnest(public.allowance_pool(p_user)) as user_id
  ),
  since as (
    select greatest(
      date_trunc('month', now() at time zone 'utc') at time zone 'utc',
      coalesce((select usage_reset_at from public.ai_user_limits where user_id = p_user), '-infinity'::timestamptz)
    ) as at
  )
  select jsonb_build_object(
    'cost_usd', coalesce((
      select sum(a.cost_usd) from public.ai_usage a join pool p on p.user_id = a.user_id, since s
      where a.created_at >= s.at
    ), 0),
    'requests_24h', (
      select count(*) from public.ai_usage a join pool p on p.user_id = a.user_id, since s
      where a.created_at > greatest(now() - interval '24 hours', s.at)
    ),
    'limit_gbp', (select monthly_limit_gbp from public.ai_user_limits where user_id = p_user),
    'guest', coalesce((select is_anonymous from auth.users where id = p_user), false),
    'shared', (select count(*) from pool) > 1
  );
$$;

revoke all on function public.ai_user_budget(uuid) from public, anon, authenticated;
grant execute on function public.ai_user_budget(uuid) to service_role;
