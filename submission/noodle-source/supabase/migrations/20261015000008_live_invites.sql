-- Invite your friends straight into a lecture room or a Showdown, without sending a link or reading out a code.
--
-- The friend sees the invitation in the app and joins with one tap. A lecture room invitation adds them to the room
-- (only the host can send one, as only the host can see the room's invite code). A Showdown is a live channel with
-- no table behind it, so its invitation carries the four-letter code and joining opens the usual join screen.
--
-- As with friends and groups, nobody reads or writes the table directly. Every action goes through the functions
-- below, which run as their owner and always act as the signed-in caller (guests cannot have friends).

create table if not exists public.live_invites (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('room', 'showdown')),
  inviter     uuid not null references auth.users on delete cascade,
  invitee     uuid not null references auth.users on delete cascade,
  room_id     uuid references public.rooms on delete cascade,
  code        text check (code is null or code ~ '^[A-Z]{4}$'),
  title       text not null default '' check (char_length(title) <= 120),
  created_at  timestamptz not null default now(),
  check ((kind = 'room' and room_id is not null and code is null) or (kind = 'showdown' and code is not null and room_id is null))
);

create unique index if not exists live_invites_room_idx on public.live_invites (room_id, invitee) where kind = 'room';
create unique index if not exists live_invites_showdown_idx on public.live_invites (code, invitee) where kind = 'showdown';
create index if not exists live_invites_invitee_idx on public.live_invites (invitee, created_at desc);
create index if not exists live_invites_inviter_idx on public.live_invites (inviter, created_at desc);

alter table public.live_invites enable row level security;
revoke all on public.live_invites from anon, authenticated;

-- How long an invitation stays open: a Showdown is over within the hour, a room lasts as long as its lecture.
create or replace function public.live_invite_open(p_kind text, p_created timestamptz)
returns boolean
language sql
immutable
as $$
  select p_created > now() - case when p_kind = 'showdown' then interval '3 hours' else interval '14 days' end;
$$;

-- Invite one friend. p_room for a lecture room you host, or p_code and p_title for a Showdown you are running.
create or replace function public.invite_friend_live(p_kind text, p_user uuid, p_room uuid default null, p_code text default null, p_title text default '')
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.friends_uid();
  room_title text;
begin
  if p_user = me then
    raise exception 'You cannot invite yourself.';
  end if;
  if not public.are_friends(me, p_user) then
    raise exception 'You can only invite your friends.';
  end if;
  -- Enough for a big class, not enough to spam everyone you know.
  if (select count(*) from public.live_invites i where i.inviter = me and i.created_at > now() - interval '1 hour') >= 60 then
    raise exception 'You have sent a lot of invitations in the last hour. Wait a little and try again.';
  end if;

  if p_kind = 'room' then
    select r.title into room_title from public.rooms r where r.id = p_room and r.owner_id = me;
    if room_title is null then
      raise exception 'Only the host can invite people to this room.';
    end if;
    if exists (select 1 from public.room_members m where m.room_id = p_room and m.user_id = p_user) then
      raise exception 'They are already in this room.';
    end if;
    insert into public.live_invites (kind, inviter, invitee, room_id, title)
    values ('room', me, p_user, p_room, left(coalesce(room_title, ''), 120))
    on conflict (room_id, invitee) where kind = 'room' do update set inviter = excluded.inviter, created_at = now();
  elsif p_kind = 'showdown' then
    if coalesce(p_code, '') !~ '^[A-Z]{4}$' then
      raise exception 'That Showdown code is not valid.';
    end if;
    insert into public.live_invites (kind, inviter, invitee, code, title)
    values ('showdown', me, p_user, p_code, left(coalesce(p_title, ''), 120))
    on conflict (code, invitee) where kind = 'showdown' do update set inviter = excluded.inviter, title = excluded.title, created_at = now();
  else
    raise exception 'Unknown kind of invitation.';
  end if;
end;
$$;

-- Friends you have already invited to a room you host, so the picker can say so.
create or replace function public.room_invited_friends(p_room uuid)
returns setof uuid
language sql
stable
security definer set search_path = public
as $$
  select i.invitee from public.live_invites i
  join public.rooms r on r.id = i.room_id and r.owner_id = auth.uid()
  where i.kind = 'room' and i.room_id = p_room and public.live_invite_open(i.kind, i.created_at);
$$;

-- Your open invitations, newest first.
create or replace function public.list_live_invites()
returns table (id uuid, kind text, title text, inviter_name text, room_id uuid, code text, created_at timestamptz)
language sql
stable
security definer set search_path = public
as $$
  select i.id, i.kind, i.title, p.display_name, i.room_id, i.code, i.created_at
  from public.live_invites i
  left join public.profiles p on p.id = i.inviter
  where i.invitee = auth.uid()
    and public.live_invite_open(i.kind, i.created_at)
    -- A room you have joined some other way needs no invitation.
    and not (i.kind = 'room' and exists (select 1 from public.room_members m where m.room_id = i.room_id and m.user_id = auth.uid()))
  order by i.created_at desc
  limit 20;
$$;

-- Accept a lecture room invitation: you join the room, as join_room() does with a code. Returns the room id.
create or replace function public.accept_room_invite(p_invite uuid, p_name text, p_color text default '#2563eb')
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.friends_uid();
  rid uuid;
begin
  select i.room_id into rid from public.live_invites i
  where i.id = p_invite and i.invitee = me and i.kind = 'room' and public.live_invite_open(i.kind, i.created_at);
  if rid is null then
    raise exception 'That invitation is no longer open. Ask the host for a new one.';
  end if;
  insert into public.room_members (room_id, user_id, display_name, color)
  values (
    rid,
    me,
    left(coalesce(nullif(trim(p_name), ''), 'Classmate'), 40),
    case when p_color ~ '^#[0-9a-fA-F]{6}$' then p_color else '#2563eb' end
  )
  on conflict (room_id, user_id) do update set display_name = excluded.display_name;
  delete from public.live_invites i where i.id = p_invite;
  return rid;
end;
$$;

-- Turn an invitation down, or clear it once you have joined a Showdown from it.
create or replace function public.dismiss_live_invite(p_invite uuid)
returns void
language sql
security definer set search_path = public
as $$
  delete from public.live_invites i where i.id = p_invite and i.invitee = auth.uid();
$$;

revoke all on function public.live_invite_open(text, timestamptz) from public, anon;
revoke all on function public.invite_friend_live(text, uuid, uuid, text, text) from public, anon;
revoke all on function public.room_invited_friends(uuid) from public, anon;
revoke all on function public.list_live_invites() from public, anon;
revoke all on function public.accept_room_invite(uuid, text, text) from public, anon;
revoke all on function public.dismiss_live_invite(uuid) from public, anon;
grant execute on function public.invite_friend_live(text, uuid, uuid, text, text) to authenticated;
grant execute on function public.room_invited_friends(uuid) to authenticated;
grant execute on function public.list_live_invites() to authenticated;
grant execute on function public.accept_room_invite(uuid, text, text) to authenticated;
grant execute on function public.dismiss_live_invite(uuid) to authenticated;
