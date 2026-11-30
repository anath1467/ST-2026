-- Study groups ("guilds"). A student makes a group for a cohort ("Biology Year 2"), shares its code, and the
-- members see a leaderboard of just that group, for this week or for all time.
--
-- Like friends, groups are for signed-in Google accounts: a guest account can vanish, and member names are shown
-- to the other members. Nobody reads or writes the tables directly. Every action goes through the functions
-- below, which run as their owner and always act as auth.uid().

-- ---------------------------------------------------------------- tables
create table if not exists public.study_groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 40),
  owner_id    uuid not null references auth.users on delete cascade,
  -- The code members share to let people in. Eight hex digits from a random uuid.
  code        text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  created_at  timestamptz not null default now()
);
create index if not exists study_groups_owner_idx on public.study_groups (owner_id);

create table if not exists public.group_members (
  group_id   uuid not null references public.study_groups on delete cascade,
  user_id    uuid not null references auth.users on delete cascade,
  joined_at  timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists group_members_user_idx on public.group_members (user_id);

alter table public.study_groups enable row level security;
alter table public.group_members enable row level security;
revoke all on public.study_groups from anon, authenticated;
revoke all on public.group_members from anon, authenticated;

-- ---------------------------------------------------------------- who is acting
create or replace function public.groups_uid()
returns uuid
language plpgsql
stable
security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'Sign in with Google to use study groups.';
  end if;
  return uid;
end;
$$;

revoke all on function public.groups_uid() from public, anon, authenticated;

-- ---------------------------------------------------------------- create and join
create or replace function public.create_group(p_name text)
returns table (group_id uuid, name text, code text)
language plpgsql
security definer set search_path = public
as $$
#variable_conflict use_column
declare
  me uuid := public.groups_uid();
  clean text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  g public.study_groups;
begin
  if char_length(clean) < 2 or char_length(clean) > 40 then
    raise exception 'Give the group a name between 2 and 40 characters.';
  end if;
  if (select count(*) from public.study_groups where owner_id = me) >= 5 then
    raise exception 'You already run 5 groups. Delete one before making another.';
  end if;

  insert into public.study_groups (name, owner_id) values (clean, me) returning * into g;
  insert into public.group_members (group_id, user_id) values (g.id, me);
  return query select g.id, g.name, g.code;
end;
$$;

-- Joins a group by its code (any case, spaces and dashes ignored). Returns the group's id.
create or replace function public.join_group(p_code text)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.groups_uid();
  wanted text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  gid uuid;
begin
  select id into gid from public.study_groups where code = wanted;
  if gid is null then
    raise exception 'That group code was not found. Check it with whoever shared it.';
  end if;
  if exists (select 1 from public.group_members where group_id = gid and user_id = me) then
    return gid;
  end if;
  if (select count(*) from public.group_members where user_id = me) >= 10 then
    raise exception 'You are in 10 groups already. Leave one first.';
  end if;
  if (select count(*) from public.group_members where group_id = gid) >= 100 then
    raise exception 'That group is full.';
  end if;
  insert into public.group_members (group_id, user_id) values (gid, me);
  return gid;
end;
$$;

-- ---------------------------------------------------------------- leave, remove, delete
-- The owner leaving hands the group to whoever joined next, or closes it if nobody else is in.
create or replace function public.leave_group(p_group uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.groups_uid();
  g public.study_groups;
  heir uuid;
begin
  select * into g from public.study_groups where id = p_group for update;
  if not found or not exists (select 1 from public.group_members where group_id = p_group and user_id = me) then
    raise exception 'You are not in that group.';
  end if;
  if g.owner_id = me then
    select user_id into heir from public.group_members
    where group_id = p_group and user_id <> me order by joined_at limit 1;
    if heir is null then
      delete from public.study_groups where id = p_group;
      return;
    end if;
    update public.study_groups set owner_id = heir where id = p_group;
  end if;
  delete from public.group_members where group_id = p_group and user_id = me;
end;
$$;

create or replace function public.remove_group_member(p_group uuid, p_user uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.groups_uid();
begin
  if not exists (select 1 from public.study_groups where id = p_group and owner_id = me) then
    raise exception 'Only the person who runs the group can remove members.';
  end if;
  if p_user = me then
    raise exception 'Use leave to go yourself.';
  end if;
  delete from public.group_members where group_id = p_group and user_id = p_user;
end;
$$;

create or replace function public.delete_group(p_group uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.groups_uid();
begin
  delete from public.study_groups where id = p_group and owner_id = me;
  if not found then
    raise exception 'Only the person who runs the group can delete it.';
  end if;
end;
$$;

-- ---------------------------------------------------------------- lists
-- Your groups. Quietly empty for guests, so a page can call it without a sign-in.
create or replace function public.list_groups()
returns table (group_id uuid, name text, code text, member_count integer, is_owner boolean, owner_name text)
language sql
stable
security definer set search_path = public
as $$
  select g.id, g.name, g.code,
    (select count(*)::integer from public.group_members x where x.group_id = g.id),
    g.owner_id = auth.uid(),
    o.display_name
  from public.group_members m
  join public.study_groups g on g.id = m.group_id
  left join public.profiles o on o.id = g.owner_id
  where m.user_id = auth.uid()
  order by m.joined_at;
$$;

-- The members of one group ranked by XP: 'all' is lifetime XP, 'week' is XP from the last 7 days.
-- Only members can look. You are always on it, even when you rank below the cut.
create or replace function public.group_leaderboard(p_group uuid, p_period text default 'all', p_limit integer default 50)
returns table (user_id uuid, display_name text, xp integer, current_streak integer, is_you boolean, rank integer)
language plpgsql
stable
security definer set search_path = public
as $$
#variable_conflict use_column
declare
  me uuid := public.groups_uid();
begin
  if not exists (select 1 from public.group_members m where m.group_id = p_group and m.user_id = me) then
    raise exception 'You are not in that group.';
  end if;

  return query
  with scores as (
    select p.id as member_id, p.display_name as member_name, p.current_streak as streak,
      case when p_period = 'week'
        then coalesce((select sum(e.amount)::integer from public.xp_events e where e.user_id = p.id and e.local_date >= current_date - 6), 0)
        else p.xp
      end as points
    from public.group_members m
    join public.profiles p on p.id = m.user_id
    where m.group_id = p_group
  ),
  ranked as (
    select s.*, (row_number() over (order by s.points desc, s.member_name, s.member_id))::integer as place
    from scores s
  )
  select r.member_id, r.member_name, r.points, r.streak, r.member_id = me, r.place
  from ranked r
  where r.place <= least(greatest(p_limit, 1), 100) or r.member_id = me
  order by r.place;
end;
$$;

revoke all on function public.create_group(text) from public, anon;
revoke all on function public.join_group(text) from public, anon;
revoke all on function public.leave_group(uuid) from public, anon;
revoke all on function public.remove_group_member(uuid, uuid) from public, anon;
revoke all on function public.delete_group(uuid) from public, anon;
revoke all on function public.list_groups() from public, anon;
revoke all on function public.group_leaderboard(uuid, text, integer) from public, anon;
grant execute on function public.create_group(text) to authenticated;
grant execute on function public.join_group(text) to authenticated;
grant execute on function public.leave_group(uuid) to authenticated;
grant execute on function public.remove_group_member(uuid, uuid) to authenticated;
grant execute on function public.delete_group(uuid) to authenticated;
grant execute on function public.list_groups() to authenticated;
grant execute on function public.group_leaderboard(uuid, text, integer) to authenticated;
