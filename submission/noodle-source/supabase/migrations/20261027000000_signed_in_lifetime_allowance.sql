-- A signed-in account's AI allowance is for life, not for a month.
--
-- Until now ai_user_budget() counted what an account had used since the 1st of the current month (or since an admin reset it),
-- so the allowance started again every month. It now counts everything the account has used, from the first request or from
-- the last admin reset. Guests are not changed: they keep their 50p lifetime trial, shared across the network.
--
-- The admin summary's per-account figure is counted the same way, and is renamed from month_usd to used_usd.
-- Run this after 20261021000000_guest_lifetime_trial.sql.
--
-- Every existing signed-in account gets a fresh £5 from the moment this runs: what it used in earlier months is not counted, because the
-- statement at the end sets its reset time to now. The usage history is kept, and so are any custom limits. Guests are left out.

create or replace function public.ai_user_budget(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  is_guest boolean;
  since_at timestamptz;
  result jsonb;
begin
  select is_anonymous into is_guest from auth.users where id = p_user;
  if not found then raise exception 'Account not found'; end if;
  if is_guest then
    perform public.register_guest_network(p_user);
    if not exists(select 1 from public.guest_trial_networks where user_id = p_user) then
      raise exception 'Guest network is not available';
    end if;
    -- DISTINCT prevents multiplying usage for guests seen on multiple matching networks.
    with pool as (
      select distinct other.user_id from public.guest_trial_networks mine
      join public.guest_trial_networks other on mine.network = other.network
      where mine.user_id = p_user
    )
    select jsonb_build_object(
      'cost_usd', coalesce(sum(a.cost_usd), 0),
      'requests_24h', count(*) filter(where a.created_at > now() - interval '24 hours'),
      'limit_gbp', 0.50, 'guest', true, 'policy_version', 2
    ) into result from public.guest_trial_usage a join pool p on p.user_id = a.user_id;
    return result;
  end if;
  -- A signed-in account's allowance is for life: everything it has used counts, from the first request or from the last time an admin reset it.
  since_at := coalesce((select usage_reset_at from public.ai_user_limits where user_id = p_user), '-infinity'::timestamptz);
  return jsonb_build_object(
    'cost_usd', coalesce((select sum(a.cost_usd) from public.ai_usage a
      where a.user_id = p_user and a.created_at >= since_at
      and not exists(select 1 from public.guest_trial_usage g where g.usage_id = a.id)), 0),
    'requests_24h', (select count(*) from public.ai_usage where user_id = p_user and created_at > greatest(since_at, now() - interval '24 hours')),
    'limit_gbp', (select monthly_limit_gbp from public.ai_user_limits where user_id = p_user),
    'guest', false, 'policy_version', 2
  );
end;
$$;
revoke all on function public.ai_user_budget(uuid) from public, anon, authenticated;
grant execute on function public.ai_user_budget(uuid) to service_role;

create or replace function public.ai_usage_summary(p_since timestamptz, p_user uuid default null)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'byModel', coalesce((
      select jsonb_agg(r order by r.total desc)
      from (
        select provider, model, count(*) as requests,
               sum(prompt_tokens) as prompt, sum(completion_tokens) as completion,
               sum(reasoning_tokens) as reasoning, sum(total_tokens) as total
        from public.ai_usage
        where created_at >= p_since and (p_user is null or user_id = p_user)
        group by provider, model
      ) r
    ), '[]'::jsonb),
    'byLabel', coalesce((
      select jsonb_agg(r order by r.total desc)
      from (
        select label, count(*) as requests, sum(total_tokens) as total
        from public.ai_usage
        where created_at >= p_since and (p_user is null or user_id = p_user)
        group by label
      ) r
    ), '[]'::jsonb),
    'byDay', coalesce((
      select jsonb_agg(r order by r.day)
      from (
        select (created_at at time zone 'UTC')::date::text as day, provider, model, count(*) as requests,
               sum(prompt_tokens) as prompt, sum(completion_tokens) as completion, sum(total_tokens) as total
        from public.ai_usage
        where created_at >= p_since and (p_user is null or user_id = p_user)
        group by 1, provider, model
      ) r
    ), '[]'::jsonb),
    'cube', coalesce((
      select jsonb_agg(r)
      from (
        select u.user_id, p.display_name as name, u.label, u.provider, u.model, count(*) as requests,
               sum(u.prompt_tokens) as prompt, sum(u.completion_tokens) as completion, sum(u.total_tokens) as total
        from public.ai_usage u
        left join public.profiles p on p.id = u.user_id
        where u.created_at >= p_since and (p_user is null or u.user_id = p_user)
        group by u.user_id, p.display_name, u.label, u.provider, u.model
        order by sum(u.total_tokens) desc
        limit 3000
      ) r
    ), '[]'::jsonb),
    -- Everyone who has used the AI in the period, for the person filter. Never narrowed by p_user.
    'people', coalesce((
      select jsonb_agg(r)
      from (
        select u.user_id, p.display_name as name, sum(u.cost_usd) as cost_usd
        from public.ai_usage u
        left join public.profiles p on p.id = u.user_id
        where u.created_at >= p_since and u.user_id is not null
        group by u.user_id, p.display_name
        order by sum(u.cost_usd) desc
        limit 300
      ) r
    ), '[]'::jsonb),
    'spend', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', s.user_id,
        'cost_usd', s.cost_usd,
        -- What the allowance counts: everything since the account was last reset, or ever.
        'used_usd', coalesce((
          select sum(a.cost_usd) from public.ai_usage a
          where a.user_id = s.user_id
            and a.created_at >= coalesce(l.usage_reset_at, '-infinity'::timestamptz)
        ), 0),
        'limit_gbp', l.monthly_limit_gbp,
        'reset_at', l.usage_reset_at
      ))
      from public.ai_user_spend s
      left join public.ai_user_limits l on l.user_id = s.user_id
    ), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(r order by r.created_at desc)
      from (
        select a.created_at, a.provider, a.model, a.label, a.prompt_tokens, a.completion_tokens,
               a.reasoning_tokens, a.total_tokens, p.display_name as name
        from public.ai_usage a
        left join public.profiles p on p.id = a.user_id
        where p_user is null or a.user_id = p_user
        order by a.created_at desc limit 25
      ) r
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.ai_usage_summary(timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.ai_usage_summary(timestamptz, uuid) to service_role;

-- A fresh lifetime allowance for every existing signed-in account, counted from now.
insert into public.ai_user_limits (user_id, usage_reset_at, updated_at)
select u.id, now(), now() from auth.users u where not coalesce(u.is_anonymous, false)
on conflict (user_id) do update set usage_reset_at = now(), updated_at = now();
