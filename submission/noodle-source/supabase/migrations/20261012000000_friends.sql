-- Friends. A player searches for a username and sends a request, the other player accepts it, and the XP leaderboard
-- then only shows you and your friends.
--
-- Friends need a signed-in Google account (not an anonymous guest): a guest account can vanish, and open search
-- over throwaway accounts would be an easy way to spam people. Nobody reads or writes the table directly. Every
-- action goes through the functions below, which run as their owner and always act as auth.uid().

-- ---------------------------------------------------------------- friendships
create table if not exists public.friendships (
  requester     uuid not null references auth.users on delete cascade,
  addressee     uuid not null references auth.users on delete cascade,
  status        text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at    timestamptz not null default now(),
  responded_at  timestamptz,
  primary key (requester, addressee),
  check (requester <> addressee)
);

-- One row per pair, whichever way round the request went.
create unique index if not exists friendships_pair_idx
  on public.friendships (least(requester, addressee), greatest(requester, addressee));
create index if not exists friendships_addressee_idx on public.friendships (addressee);

alter table public.friendships enable row level security;
revoke all on public.friendships from anon, authenticated;

-- ---------------------------------------------------------------- who is acting
-- The caller's id, or an error for anyone who is not signed in with a real account.
create or replace function public.friends_uid()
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
    raise exception 'Sign in with Google to add friends.';
  end if;
  return uid;
end;
$$;

revoke all on function public.friends_uid() from public, anon, authenticated;

-- ---------------------------------------------------------------- search
-- Usernames that start with the text, exact matches first. Only real (non-guest) accounts show up.
-- relation says what already exists between you and them: none, friend, outgoing (you asked) or incoming (they asked).
create or replace function public.search_noodlers(p_query text)
returns table (user_id uuid, display_name text, xp integer, relation text)
language plpgsql
stable
security definer set search_path = public
as $$
#variable_conflict use_column
declare
  uid uuid := public.friends_uid();
  q text := btrim(regexp_replace(coalesce(p_query, ''), '\s+', ' ', 'g'));
  pattern text;
begin
  if char_length(q) < 2 then
    return;
  end if;
  pattern := replace(replace(replace(lower(left(q, 30)), '\', '\\'), '%', '\%'), '_', '\_') || '%';

  return query
  select p.id, p.display_name, p.xp,
    case
      when f.status = 'accepted' then 'friend'
      when f.requester = uid then 'outgoing'
      when f.requester is not null then 'incoming'
      else 'none'
    end
  from public.profiles p
  join auth.users u on u.id = p.id and not coalesce(u.is_anonymous, false)
  left join public.friendships f
    on (f.requester = uid and f.addressee = p.id) or (f.addressee = uid and f.requester = p.id)
  where p.id <> uid
    and lower(p.display_name) like pattern
  order by (lower(p.display_name) = lower(q)) desc, p.display_name
  limit 8;
end;
$$;

-- ---------------------------------------------------------------- requests
-- Asks someone to be friends. If they had already asked you, this accepts their request instead.
-- Returns 'requested' or 'friends'.
create or replace function public.send_friend_request(p_user uuid)
returns text
language plpgsql
security definer set search_path = public
as $$
declare
  uid uuid := public.friends_uid();
  existing public.friendships;
begin
  if p_user is null or p_user = uid then
    raise exception 'You cannot add yourself.';
  end if;
  if not exists (
    select 1 from public.profiles p join auth.users u on u.id = p.id
    where p.id = p_user and not coalesce(u.is_anonymous, false)
  ) then
    raise exception 'That noodler was not found.';
  end if;

  select * into existing from public.friendships
  where (requester = uid and addressee = p_user) or (requester = p_user and addressee = uid)
  for update;

  if found then
    if existing.status = 'accepted' then
      return 'friends';
    end if;
    if existing.requester = uid then
      return 'requested';
    end if;
    update public.friendships set status = 'accepted', responded_at = now()
    where requester = p_user and addressee = uid;
    return 'friends';
  end if;

  if (select count(*) from public.friendships where requester = uid and status = 'pending') >= 30 then
    raise exception 'You have 30 requests waiting. Wait for some to be answered, or cancel a few.';
  end if;

  insert into public.friendships (requester, addressee) values (uid, p_user);
  return 'requested';
end;
$$;

-- Accepts or declines a request someone sent you.
create or replace function public.respond_friend_request(p_from uuid, p_accept boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  uid uuid := public.friends_uid();
begin
  if p_accept then
    update public.friendships set status = 'accepted', responded_at = now()
    where requester = p_from and addressee = uid and status = 'pending';
  else
    delete from public.friendships
    where requester = p_from and addressee = uid and status = 'pending';
  end if;
  if not found then
    raise exception 'That request is no longer there.';
  end if;
end;
$$;

-- Removes a friend, or cancels a request you sent. Does nothing if there was nothing to remove.
create or replace function public.remove_friend(p_user uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  uid uuid := public.friends_uid();
begin
  delete from public.friendships
  where (requester = uid and addressee = p_user) or (requester = p_user and addressee = uid);
end;
$$;

-- ---------------------------------------------------------------- lists
-- Everyone connected to you. status is friend, incoming (they asked you) or outgoing (you asked them).
-- Quietly empty for guests, so the home page can call it without a sign-in.
create or replace function public.list_friends()
returns table (user_id uuid, display_name text, xp integer, current_streak integer, status text)
language sql
stable
security definer set search_path = public
as $$
  select p.id, p.display_name, p.xp, p.current_streak,
    case
      when f.status = 'accepted' then 'friend'
      when f.requester = auth.uid() then 'outgoing'
      else 'incoming'
    end
  from public.friendships f
  join public.profiles p on p.id = case when f.requester = auth.uid() then f.addressee else f.requester end
  where f.requester = auth.uid() or f.addressee = auth.uid();
$$;

-- ---------------------------------------------------------------- leaderboard
-- The XP leaderboard is now you and your friends. You are always on it, even when you rank below the cut.
drop function if exists public.get_leaderboard(integer);
create function public.get_leaderboard(p_limit integer default 20)
returns table (display_name text, xp integer, current_streak integer, is_you boolean, rank integer)
language sql
stable
security definer set search_path = public
as $$
  with circle as (
    select p.display_name, p.xp, p.current_streak, p.id = auth.uid() as is_you,
      (row_number() over (order by p.xp desc, p.display_name, p.id))::integer as rank
    from public.profiles p
    where p.id = auth.uid()
      or exists (
        select 1 from public.friendships f
        where f.status = 'accepted'
          and ((f.requester = auth.uid() and f.addressee = p.id) or (f.addressee = auth.uid() and f.requester = p.id))
      )
  )
  select c.display_name, c.xp, c.current_streak, c.is_you, c.rank
  from circle c
  where c.rank <= least(greatest(p_limit, 1), 50) or c.is_you
  order by c.rank;
$$;

revoke all on function public.search_noodlers(text) from public, anon;
revoke all on function public.send_friend_request(uuid) from public, anon;
revoke all on function public.respond_friend_request(uuid, boolean) from public, anon;
revoke all on function public.remove_friend(uuid) from public, anon;
revoke all on function public.list_friends() from public, anon;
revoke all on function public.get_leaderboard(integer) from public, anon;
grant execute on function public.search_noodlers(text) to authenticated;
grant execute on function public.send_friend_request(uuid) to authenticated;
grant execute on function public.respond_friend_request(uuid, boolean) to authenticated;
grant execute on function public.remove_friend(uuid) to authenticated;
grant execute on function public.list_friends() to authenticated;
grant execute on function public.get_leaderboard(integer) to authenticated;
