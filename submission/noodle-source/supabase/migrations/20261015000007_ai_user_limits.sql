-- Admin controls over each account's AI allowance: reset what an account has used this month, or give it its own
-- monthly limit. Also lets the admin panel look at one person at a time.
--
-- Everything here is called only by the server with the service key. A reset does not delete history: it records
-- when it happened, and this month's count starts again from then. The usage rows (and the admin graphs) stay.

create table if not exists public.ai_user_limits (
  user_id uuid primary key references auth.users on delete cascade,
  -- null means the default allowance applies.
  monthly_limit_gbp numeric(10, 2) check (monthly_limit_gbp is null or monthly_limit_gbp >= 0),
  -- This month's count starts again from here (never earlier than the 1st of the month).
  usage_reset_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.ai_user_limits enable row level security;
revoke all on public.ai_user_limits from anon, authenticated;

create or replace function public.admin_reset_ai_usage(p_user uuid)
returns void
language sql
security definer set search_path = public
as $$
  insert into public.ai_user_limits (user_id, usage_reset_at, updated_at)
  values (p_user, now(), now())
  on conflict (user_id) do update set usage_reset_at = now(), updated_at = now();
$$;

-- p_limit_gbp null clears the account's own limit, so the default applies again.
create or replace function public.admin_set_ai_limit(p_user uuid, p_limit_gbp numeric)
returns void
language sql
security definer set search_path = public
as $$
  insert into public.ai_user_limits (user_id, monthly_limit_gbp, updated_at)
  values (p_user, p_limit_gbp, now())
  on conflict (user_id) do update set monthly_limit_gbp = p_limit_gbp, updated_at = now();
$$;

revoke all on function public.admin_reset_ai_usage(uuid) from public, anon, authenticated;
revoke all on function public.admin_set_ai_limit(uuid, numeric) from public, anon, authenticated;
grant execute on function public.admin_reset_ai_usage(uuid) to service_role;
grant execute on function public.admin_set_ai_limit(uuid, numeric) to service_role;

-- The allowance check: this month's spend (from the 1st, or from a reset if that is later), requests in the last
-- 24 hours, and the account's own limit if it has one.
create or replace function public.ai_user_budget(p_user uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  with since as (
    select greatest(
      date_trunc('month', now() at time zone 'utc') at time zone 'utc',
      coalesce((select usage_reset_at from public.ai_user_limits where user_id = p_user), '-infinity'::timestamptz)
    ) as at
  )
  select jsonb_build_object(
    'cost_usd', coalesce((select sum(a.cost_usd) from public.ai_usage a, since s where a.user_id = p_user and a.created_at >= s.at), 0),
    'requests_24h', (select count(*) from public.ai_usage a, since s where a.user_id = p_user and a.created_at > greatest(now() - interval '24 hours', s.at)),
    'limit_gbp', (select monthly_limit_gbp from public.ai_user_limits where user_id = p_user)
  );
$$;

revoke all on function public.ai_user_budget(uuid) from public, anon, authenticated;
grant execute on function public.ai_user_budget(uuid) to service_role;

-- The summary now takes an optional person. The old one-argument version is dropped, since two versions would make
-- a call with only p_since ambiguous.
drop function if exists public.ai_usage_summary(timestamptz);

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
        'month_usd', coalesce((
          select sum(a.cost_usd) from public.ai_usage a
          where a.user_id = s.user_id
            and a.created_at >= greatest(
              date_trunc('month', now() at time zone 'utc') at time zone 'utc',
              coalesce(l.usage_reset_at, '-infinity'::timestamptz)
            )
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
