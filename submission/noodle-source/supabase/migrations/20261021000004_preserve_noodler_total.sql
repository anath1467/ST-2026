-- Preserve the historical guest + registered account total at rollout.
-- Only growth in the deduplicated population contributes after this point.
-- This is a one-time baseline, not a per-request count of anonymous Auth rows.
alter function public.site_stats() rename to unique_noodler_stats;
revoke all on function public.unique_noodler_stats() from public, anon, authenticated;

create table public.noodler_count_baseline (
  singleton boolean primary key default true check (singleton),
  historical_total bigint not null,
  unique_total bigint not null
);
alter table public.noodler_count_baseline enable row level security;
revoke all on public.noodler_count_baseline from public, anon, authenticated;

insert into public.noodler_count_baseline(singleton, historical_total, unique_total)
select true, (select count(*) from auth.users),
  (public.unique_noodler_stats() ->> 'users')::bigint;

create function public.site_stats()
returns jsonb language sql stable security definer set search_path = public as $$
  select s.stats || jsonb_build_object('users',
    b.historical_total + greatest(0, (s.stats ->> 'users')::bigint - b.unique_total))
  from public.noodler_count_baseline b
  cross join (select public.unique_noodler_stats() as stats) s;
$$;
revoke all on function public.site_stats() from public;
grant execute on function public.site_stats() to anon, authenticated;
