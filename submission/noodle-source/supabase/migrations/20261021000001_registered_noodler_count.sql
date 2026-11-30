-- Anonymous accounts are sessions, not reliably identifiable people. Private windows
-- can change device traits or lose storage, so device deduplication still inflates
-- the total. Count registered accounts only, including guests that later sign up.
-- Recomputing from auth.users also excludes all existing anonymous duplicates.
create or replace function public.site_stats()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'users', (
      select count(*)
      from public.profiles p
      join auth.users u on u.id = p.id
      where u.is_anonymous is false
    ),
    'interested', (select count(*) from public.site_interest),
    'you_interested', exists (select 1 from public.site_interest where user_id = auth.uid())
  );
$$;

revoke all on function public.site_stats() from public;
grant execute on function public.site_stats() to anon, authenticated;
