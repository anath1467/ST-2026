-- AI usage for the admin panel: one row per answered AI request, with its token counts.
--
-- Only the server touches this table, using the Supabase service key (SUPABASE_SERVICE_ROLE_KEY). Row security is
-- on with no policies and the app's own roles have no grants, so players cannot read or write it from the browser.
-- Cost is worked out in server/pricing.ts, not here, so prices can change without a migration.

create table if not exists public.ai_usage (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  provider text not null check (char_length(provider) between 1 and 40),
  model text not null check (char_length(model) between 1 and 120),
  -- What the request was for: a game mode, 'teach', 'annotate', 'cheatsheet' and so on.
  label text not null default 'other' check (char_length(label) between 1 and 40),
  prompt_tokens integer not null default 0 check (prompt_tokens >= 0),
  completion_tokens integer not null default 0 check (completion_tokens >= 0),
  reasoning_tokens integer not null default 0 check (reasoning_tokens >= 0),
  total_tokens integer not null default 0 check (total_tokens >= 0)
);

create index if not exists ai_usage_created_at_idx on public.ai_usage (created_at desc);

alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

-- Totals since a point in time, for the admin panel. Callable only with the service key.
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
    'recent', coalesce((
      select jsonb_agg(r order by r.created_at desc)
      from (
        select created_at, provider, model, label, prompt_tokens, completion_tokens, reasoning_tokens, total_tokens
        from public.ai_usage order by created_at desc limit 25
      ) r
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.ai_usage_summary(timestamptz) from public, anon, authenticated;
grant execute on function public.ai_usage_summary(timestamptz) to service_role;

-- The admin panel is for one account: the signed-in Google account whose username is jaffacakeenjoyer. Guest
-- accounts that share the name are not included, and the access is tied to the account, not the name, so
-- renaming does not move it.
insert into public.feature_access (user_id, feature)
select p.id, 'admin'
from public.profiles p
join auth.users u on u.id = p.id and not coalesce(u.is_anonymous, false)
where p.display_name = 'jaffacakeenjoyer'
on conflict do nothing;
