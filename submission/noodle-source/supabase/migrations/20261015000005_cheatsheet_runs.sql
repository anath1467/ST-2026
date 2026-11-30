-- Cheat sheets are open to everyone, with one new sheet per account per 24 hours.
--
-- Making a sheet takes many AI requests (one per batch of slides, plus one to organise), so the limit is on
-- "runs", not requests. A run is claimed once with start_cheatsheet_run(); every AI request for that sheet then
-- has to present the run id, and the server spends one request from it with use_cheatsheet_run(). A run can be
-- picked up again for 48 hours (long courses stop and carry on) and is capped at 400 requests, so a claimed run
-- cannot be used as a free pass to the AI.
--
-- Players cannot read or write the table; they only call the two functions.

create table if not exists public.cheatsheet_runs (
  run_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  started_at timestamptz not null default now(),
  requests integer not null default 0
);

create index if not exists cheatsheet_runs_user_idx on public.cheatsheet_runs (user_id, started_at desc);

alter table public.cheatsheet_runs enable row level security;
revoke all on public.cheatsheet_runs from anon, authenticated;

-- Claims today's sheet. {allowed: true, run_id} when none was started in the last 24 hours, otherwise
-- {allowed: false, next_at} with when the next one opens up.
create or replace function public.start_cheatsheet_run()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  last_start timestamptz;
  new_run uuid;
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;
  -- Two tabs claiming at once should not both get through.
  perform pg_advisory_xact_lock(hashtextextended('cheatsheet:' || uid::text, 0));
  select max(started_at) into last_start from public.cheatsheet_runs where user_id = uid;
  if last_start is not null and last_start > now() - interval '24 hours' then
    return jsonb_build_object('allowed', false, 'next_at', last_start + interval '24 hours');
  end if;
  insert into public.cheatsheet_runs (user_id) values (uid) returning run_id into new_run;
  return jsonb_build_object('allowed', true, 'run_id', new_run);
end;
$$;

-- When the next sheet can be started: null if now, otherwise the time. Read only, for the page to say so.
create or replace function public.cheatsheet_next_at()
returns timestamptz
language sql
stable
security definer set search_path = public
as $$
  select case when max(started_at) > now() - interval '24 hours' then max(started_at) + interval '24 hours' end
  from public.cheatsheet_runs where user_id = auth.uid();
$$;

-- Spends one AI request from a run. True when the run is yours, less than 48 hours old and under its cap.
create or replace function public.use_cheatsheet_run(p_run uuid)
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  hit integer;
begin
  update public.cheatsheet_runs
  set requests = requests + 1
  where run_id = p_run
    and user_id = auth.uid()
    and started_at > now() - interval '48 hours'
    and requests < 400;
  get diagnostics hit = row_count;
  return hit > 0;
end;
$$;

revoke all on function public.start_cheatsheet_run() from public, anon;
revoke all on function public.use_cheatsheet_run(uuid) from public, anon;
revoke all on function public.cheatsheet_next_at() from public, anon;
grant execute on function public.cheatsheet_next_at() to authenticated;
grant execute on function public.start_cheatsheet_run() to authenticated;
grant execute on function public.use_cheatsheet_run(uuid) to authenticated;
