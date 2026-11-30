-- Who made each AI request and what it cost, so the admin panel can show spending per person and per task, and
-- so each ordinary account can be held to a monthly allowance (the calendar month, UTC).
--
-- user_id is the account that asked (null for rows saved before this, or when there are no accounts). It is kept
-- if the account is deleted, so the totals do not change. cost_usd is worked out by the server from its price
-- table when the row is saved. Only the server (service key) reads or writes any of this.

alter table public.ai_usage add column if not exists user_id uuid references auth.users on delete set null;
alter table public.ai_usage add column if not exists cost_usd numeric(12, 6) not null default 0;
create index if not exists ai_usage_user_idx on public.ai_usage (user_id, created_at desc);

-- An all-time total per account, kept up to date by a trigger. The admin panel shows it beside this month's.
create table if not exists public.ai_user_spend (
  user_id uuid primary key references auth.users on delete cascade,
  cost_usd numeric(14, 6) not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.ai_user_spend enable row level security;
revoke all on public.ai_user_spend from anon, authenticated;

create or replace function public.add_ai_user_spend()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.ai_user_spend (user_id, cost_usd, updated_at)
  values (new.user_id, new.cost_usd, now())
  on conflict (user_id) do update
    set cost_usd = public.ai_user_spend.cost_usd + excluded.cost_usd, updated_at = now();
  return null;
end;
$$;

drop trigger if exists ai_usage_user_spend on public.ai_usage;
create trigger ai_usage_user_spend
  after insert on public.ai_usage
  for each row when (new.user_id is not null and new.cost_usd > 0)
  execute function public.add_ai_user_spend();

-- What the server needs to decide whether an account may make another AI request.
create or replace function public.ai_user_budget(p_user uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  -- cost_usd is this calendar month's spend (UTC), so the allowance starts again on the 1st.
  select jsonb_build_object(
    'cost_usd', coalesce((
      select sum(cost_usd) from public.ai_usage
      where user_id = p_user and created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'
    ), 0),
    'requests_24h', (select count(*) from public.ai_usage where user_id = p_user and created_at > now() - interval '24 hours')
  );
$$;

revoke all on function public.ai_user_budget(uuid) from public, anon, authenticated;
grant execute on function public.ai_user_budget(uuid) to service_role;

-- Same shape as before, plus 'cube' (one row per person, task, provider and model, which the server prices and
-- adds up by person or by task) and 'spend' (each person's all-time total against their allowance).
create or replace function public.ai_usage_summary(p_since timestamptz)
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
        from public.ai_usage where created_at >= p_since
        group by provider, model
      ) r
    ), '[]'::jsonb),
    'byLabel', coalesce((
      select jsonb_agg(r order by r.total desc)
      from (
        select label, count(*) as requests, sum(total_tokens) as total
        from public.ai_usage where created_at >= p_since
        group by label
      ) r
    ), '[]'::jsonb),
    'byDay', coalesce((
      select jsonb_agg(r order by r.day)
      from (
        select (created_at at time zone 'UTC')::date::text as day, provider, model, count(*) as requests,
               sum(prompt_tokens) as prompt, sum(completion_tokens) as completion, sum(total_tokens) as total
        from public.ai_usage where created_at >= p_since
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
        where u.created_at >= p_since
        group by u.user_id, p.display_name, u.label, u.provider, u.model
        order by sum(u.total_tokens) desc
        limit 3000
      ) r
    ), '[]'::jsonb),
    'spend', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', s.user_id,
        'cost_usd', s.cost_usd,
        'month_usd', coalesce((
          select sum(a.cost_usd) from public.ai_usage a
          where a.user_id = s.user_id and a.created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'
        ), 0)
      ))
      from public.ai_user_spend s
    ), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(r order by r.created_at desc)
      from (
        select a.created_at, a.provider, a.model, a.label, a.prompt_tokens, a.completion_tokens,
               a.reasoning_tokens, a.total_tokens, p.display_name as name
        from public.ai_usage a
        left join public.profiles p on p.id = a.user_id
        order by a.created_at desc limit 25
      ) r
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.ai_usage_summary(timestamptz) from public, anon, authenticated;
grant execute on function public.ai_usage_summary(timestamptz) to service_role;
