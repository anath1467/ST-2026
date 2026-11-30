-- Group invitations. A member of a group can invite one of their friends. The friend sees the invitation and
-- accepts or declines it. (Sharing the group code still works for people who are not friends yet.)
--
-- As with friends and groups, nobody reads or writes the table directly. Every action goes through the functions
-- below, which run as their owner and always act as auth.uid().

-- ---------------------------------------------------------------- table
create table if not exists public.group_invites (
  group_id    uuid not null references public.study_groups on delete cascade,
  invitee     uuid not null references auth.users on delete cascade,
  inviter     uuid not null references auth.users on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (group_id, invitee)
);
create index if not exists group_invites_invitee_idx on public.group_invites (invitee);

alter table public.group_invites enable row level security;
revoke all on public.group_invites from anon, authenticated;

-- ---------------------------------------------------------------- helper
create or replace function public.are_friends(a uuid, b uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester = a and f.addressee = b) or (f.requester = b and f.addressee = a))
  );
$$;

revoke all on function public.are_friends(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- invitations
-- Your friends who are not in the group yet, and whether you have already invited them. Members only.
create or replace function public.group_invite_candidates(p_group uuid)
returns table (user_id uuid, display_name text, invited boolean)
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
  select p.id, p.display_name,
    exists (select 1 from public.group_invites i where i.group_id = p_group and i.invitee = p.id)
  from public.friendships f
  join public.profiles p on p.id = case when f.requester = me then f.addressee else f.requester end
  where f.status = 'accepted'
    and (f.requester = me or f.addressee = me)
    and not exists (select 1 from public.group_members m where m.group_id = p_group and m.user_id = p.id)
  order by p.display_name;
end;
$$;

create or replace function public.invite_to_group(p_group uuid, p_user uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.groups_uid();
begin
  if not exists (select 1 from public.group_members m where m.group_id = p_group and m.user_id = me) then
    raise exception 'You are not in that group.';
  end if;
  if not public.are_friends(me, p_user) then
    raise exception 'You can only invite your friends.';
  end if;
  if exists (select 1 from public.group_members m where m.group_id = p_group and m.user_id = p_user) then
    raise exception 'They are already in that group.';
  end if;
  if (select count(*) from public.group_members m where m.group_id = p_group) >= 100 then
    raise exception 'That group is full.';
  end if;
  if (select count(*) from public.group_invites i where i.group_id = p_group) >= 50 then
    raise exception 'That group has too many open invitations. Wait for some to be answered.';
  end if;
  insert into public.group_invites (group_id, invitee, inviter) values (p_group, p_user, me)
  on conflict (group_id, invitee) do nothing;
end;
$$;

-- Invitations waiting for your answer.
create or replace function public.list_group_invites()
returns table (group_id uuid, group_name text, inviter_name text, member_count integer)
language sql
stable
security definer set search_path = public
as $$
  select g.id, g.name, p.display_name,
    (select count(*)::integer from public.group_members x where x.group_id = g.id)
  from public.group_invites i
  join public.study_groups g on g.id = i.group_id
  left join public.profiles p on p.id = i.inviter
  where i.invitee = auth.uid()
  order by i.created_at desc;
$$;

create or replace function public.respond_group_invite(p_group uuid, p_accept boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.groups_uid();
begin
  if not exists (select 1 from public.group_invites i where i.group_id = p_group and i.invitee = me) then
    raise exception 'That invitation is no longer open.';
  end if;
  if p_accept and not exists (select 1 from public.group_members m where m.group_id = p_group and m.user_id = me) then
    if (select count(*) from public.group_members m where m.user_id = me) >= 10 then
      raise exception 'You are in 10 groups already. Leave one first.';
    end if;
    if (select count(*) from public.group_members m where m.group_id = p_group) >= 100 then
      raise exception 'That group is full.';
    end if;
    insert into public.group_members (group_id, user_id) values (p_group, me);
  end if;
  delete from public.group_invites i where i.group_id = p_group and i.invitee = me;
end;
$$;

revoke all on function public.group_invite_candidates(uuid) from public, anon;
revoke all on function public.invite_to_group(uuid, uuid) from public, anon;
revoke all on function public.list_group_invites() from public, anon;
revoke all on function public.respond_group_invite(uuid, boolean) from public, anon;
grant execute on function public.group_invite_candidates(uuid) to authenticated;
grant execute on function public.invite_to_group(uuid, uuid) to authenticated;
grant execute on function public.list_group_invites() to authenticated;
grant execute on function public.respond_group_invite(uuid, boolean) to authenticated;
