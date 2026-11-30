-- Noodle schema: profiles with XP/streaks, study sets, cached AI generations and an XP ledger.
-- Run in the Supabase SQL editor, or with `supabase db push`.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- profiles
create table if not exists public.profiles (
  id               uuid primary key references auth.users on delete cascade,
  display_name     text not null default 'Noodler',
  xp               integer not null default 0 check (xp >= 0),
  daily_goal       integer not null default 50 check (daily_goal between 10 and 500),
  current_streak   integer not null default 0,
  longest_streak   integer not null default 0,
  last_study_date  date,
  goal_days        integer not null default 0,
  crams_completed  integer not null default 0,
  interests        text[] not null default '{}',
  created_at       timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Read own profile" on public.profiles
  for select using (auth.uid() = id);

create policy "Update own profile" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- Players may only edit cosmetic fields. XP and streaks change through award_xp().
revoke update on public.profiles from authenticated, anon;
grant update (display_name, daily_goal, interests) on public.profiles to authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), 'Noodler ' || upper(substr(new.id::text, 1, 4)))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- study sets
create table if not exists public.study_sets (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  title         text not null,
  notes         text not null check (char_length(notes) <= 60000),
  instructions  text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists study_sets_user_idx on public.study_sets (user_id, updated_at desc);
alter table public.study_sets enable row level security;

create policy "Own study sets" on public.study_sets
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------- generations
create table if not exists public.generations (
  id          uuid primary key default gen_random_uuid(),
  set_id      uuid not null references public.study_sets on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  mode        text not null,
  options     jsonb not null default '{}',
  content     jsonb not null,
  progress    jsonb not null default '{}',
  created_at  timestamptz not null default now()
);

create index if not exists generations_set_idx on public.generations (set_id, mode, created_at desc);
alter table public.generations enable row level security;

create policy "Own generations" on public.generations
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------- XP ledger
create table if not exists public.xp_events (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users on delete cascade,
  amount      integer not null check (amount between 1 and 400),
  source      text not null,
  set_id      uuid references public.study_sets on delete set null,
  local_date  date not null,
  created_at  timestamptz not null default now()
);

create index if not exists xp_events_user_date_idx on public.xp_events (user_id, local_date);
alter table public.xp_events enable row level security;

create policy "Read own XP" on public.xp_events
  for select using (auth.uid() = user_id);

-- Awards XP and updates streak, daily-goal count and cram count in one transaction.
-- p_local_date is the player's calendar date, so streaks follow their timezone.
create or replace function public.award_xp(
  p_amount integer,
  p_source text,
  p_local_date date,
  p_set_id uuid default null
)
returns public.profiles
language plpgsql
security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  prof public.profiles;
  before_total integer;
  next_streak integer;
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;
  if p_amount < 1 or p_amount > 400 then
    raise exception 'XP amount out of range';
  end if;
  if p_local_date < current_date - 1 or p_local_date > current_date + 1 then
    raise exception 'Date out of range';
  end if;

  select * into prof from public.profiles where id = uid for update;
  if not found then
    insert into public.profiles (id) values (uid) returning * into prof;
  end if;

  select coalesce(sum(amount), 0) into before_total
  from public.xp_events where user_id = uid and local_date = p_local_date;

  insert into public.xp_events (user_id, amount, source, set_id, local_date)
  values (uid, p_amount, left(p_source, 40), p_set_id, p_local_date);

  if prof.last_study_date is null or prof.last_study_date < p_local_date - 1 then
    next_streak := 1;
  elsif prof.last_study_date = p_local_date - 1 then
    next_streak := prof.current_streak + 1;
  else
    next_streak := greatest(prof.current_streak, 1);
  end if;

  update public.profiles set
    xp = xp + p_amount,
    current_streak = next_streak,
    longest_streak = greatest(longest_streak, next_streak),
    last_study_date = greatest(coalesce(last_study_date, p_local_date), p_local_date),
    goal_days = goal_days + case when before_total < daily_goal and before_total + p_amount >= daily_goal then 1 else 0 end,
    crams_completed = crams_completed + case when p_source = 'cram' then 1 else 0 end
  where id = uid
  returning * into prof;

  return prof;
end;
$$;

revoke all on function public.award_xp(integer, text, date, uuid) from public, anon;
grant execute on function public.award_xp(integer, text, date, uuid) to authenticated;

-- Public leaderboard: exposes only name, XP and streak.
create or replace function public.get_leaderboard(p_limit integer default 20)
returns table (display_name text, xp integer, current_streak integer, is_you boolean)
language sql
stable
security definer set search_path = public
as $$
  select p.display_name, p.xp, p.current_streak, p.id = auth.uid()
  from public.profiles p
  where p.xp > 0
  order by p.xp desc
  limit least(greatest(p_limit, 1), 50);
$$;

grant execute on function public.get_leaderboard(integer) to authenticated, anon;
