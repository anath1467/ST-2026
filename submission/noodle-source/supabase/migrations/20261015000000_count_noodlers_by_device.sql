-- Count noodlers by device instead of by account.
--
-- Every private (incognito) window starts with empty storage, so it signs in as a brand new anonymous guest, and
-- counting profiles counted each of those windows as another person. Supabase Auth records the IP address and
-- browser of every session, so guests are now grouped by the device their first session came from:
--   * each Google account is one noodler,
--   * guests count once per device,
--   * guests on a device where a Google account has signed in are already counted by that account.
-- A guest with no session left falls back to counting on its own.

create or replace function public.site_stats()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  with guest as (
    select coalesce(
      (select host(s.ip) || ' ' || coalesce(s.user_agent, '') from auth.sessions s where s.user_id = u.id order by s.created_at limit 1),
      u.id::text
    ) as device
    from public.profiles p
    join auth.users u on u.id = p.id
    where coalesce(u.is_anonymous, false)
  ),
  account_device as (
    select distinct host(s.ip) || ' ' || coalesce(s.user_agent, '') as device
    from auth.sessions s
    join auth.users u on u.id = s.user_id
    where not coalesce(u.is_anonymous, false)
  )
  select jsonb_build_object(
    'users',
      (select count(*) from public.profiles p join auth.users u on u.id = p.id where not coalesce(u.is_anonymous, false))
      + (select count(distinct g.device) from guest g where not exists (select 1 from account_device a where a.device = g.device)),
    'interested', (select count(*) from public.site_interest),
    'you_interested', exists (select 1 from public.site_interest where user_id = auth.uid())
  );
$$;

revoke all on function public.site_stats() from public;
grant execute on function public.site_stats() to anon, authenticated;
