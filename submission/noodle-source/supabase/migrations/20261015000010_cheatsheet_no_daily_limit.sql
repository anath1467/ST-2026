-- Cheat sheets are no longer limited to one a day.
--
-- Making a sheet still takes a "run", claimed with start_cheatsheet_run() and spent one request at a time with
-- use_cheatsheet_run() (a run lasts 48 hours and is capped at 400 requests), but claiming one now always works.
-- What it costs is already held back by the monthly AI allowance. The app asks the player to confirm before a
-- second sheet in 24 hours, and says roughly what it will use. cheatsheets_today() is how it knows.

-- Claims a run for a new sheet. Always {allowed: true, run_id}.
create or replace function public.start_cheatsheet_run()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  new_run uuid;
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;
  insert into public.cheatsheet_runs (user_id) values (uid) returning run_id into new_run;
  return jsonb_build_object('allowed', true, 'run_id', new_run);
end;
$$;

-- How many sheets were started in the last 24 hours. Guests seen on one device are counted together when the
-- guest device migration (allowance_pool) is in place, which is the same grouping their AI allowance uses.
create or replace function public.cheatsheets_today()
returns integer
language plpgsql
stable
security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  total integer;
begin
  if uid is null then
    return 0;
  end if;
  if to_regproc('public.allowance_pool(uuid)') is not null then
    execute 'select count(*) from public.cheatsheet_runs where started_at > now() - interval ''24 hours'' and user_id = any(public.allowance_pool($1))'
      into total using uid;
  else
    select count(*) into total from public.cheatsheet_runs where user_id = uid and started_at > now() - interval '24 hours';
  end if;
  return coalesce(total, 0);
end;
$$;

-- Replaced by cheatsheets_today().
drop function if exists public.cheatsheet_next_at();

revoke all on function public.start_cheatsheet_run() from public, anon;
revoke all on function public.cheatsheets_today() from public, anon;
grant execute on function public.start_cheatsheet_run() to authenticated;
grant execute on function public.cheatsheets_today() to authenticated;
