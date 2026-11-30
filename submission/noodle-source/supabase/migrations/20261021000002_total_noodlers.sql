-- Count every Auth user once, including anonymous guests and signed-in accounts.
-- Device/session deduplication is useful for allowances, but not for this account total.
-- Linking a guest to Google keeps its Auth id, so that upgrade still counts once.
create or replace function public.site_stats()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'users', (select count(*) from auth.users),
    'interested', (select count(*) from public.site_interest),
    'you_interested', exists (
      select 1 from public.site_interest where user_id = auth.uid()
    )
  );
$$;

revoke all on function public.site_stats() from public;
grant execute on function public.site_stats() to anon, authenticated;
