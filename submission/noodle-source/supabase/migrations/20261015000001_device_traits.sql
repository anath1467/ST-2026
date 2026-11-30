-- Tell devices apart on shared networks.
--
-- Grouping guests by IP address and browser alone merges everyone on campus Wi-Fi who uses the same browser
-- version. The app now also sends a few traits of the machine (screen, GPU, time zone, languages, CPU cores),
-- which a private window shares with a normal one but two students' laptops rarely do. The server mixes them
-- with the IP address and browser it sees and keeps only the hash.
--
-- A player can have several devices: a laptop that moves from home to campus gets a new hash on each network.
-- So a guest counts as a noodler unless one of their devices also belongs to a Google account or to an older
-- guest. Players who have not opened the app since this change fall back to the IP address and browser of their
-- first session.

create table if not exists public.devices (
  user_id     uuid not null references auth.users on delete cascade,
  device      text not null,
  created_at  timestamptz not null default now(),
  primary key (user_id, device)
);

create index if not exists devices_device_idx on public.devices (device);

-- Nobody reads or writes this directly. The functions below run as their owner.
alter table public.devices enable row level security;
revoke all on public.devices from anon, authenticated;

create or replace function public.note_device(p_traits text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  headers jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  ip text := trim(coalesce(
    nullif(headers ->> 'cf-connecting-ip', ''),
    nullif(split_part(headers ->> 'x-forwarded-for', ',', 1), ''),
    headers ->> 'x-real-ip',
    ''
  ));
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;
  -- Enough for a laptop that roams between networks, without letting one player fill the table.
  if (select count(*) from public.devices where user_id = uid) >= 20 then
    return;
  end if;
  insert into public.devices (user_id, device)
  values (uid, md5(ip || '|' || coalesce(headers ->> 'user-agent', '') || '|' || left(coalesce(p_traits, ''), 1000)))
  on conflict do nothing;
end;
$$;

create or replace function public.site_stats()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  with person as (
    select u.id, u.created_at, coalesce(u.is_anonymous, false) as guest
    from public.profiles p
    join auth.users u on u.id = p.id
  ),
  device as (
    select d.user_id, d.device from public.devices d
    union all
    -- Not seen since devices were noted: the IP address and browser of their first session.
    select pe.id, coalesce(
      (select 'session:' || host(s.ip) || ' ' || coalesce(s.user_agent, '') from auth.sessions s where s.user_id = pe.id order by s.created_at limit 1),
      'user:' || pe.id
    )
    from person pe
    where not exists (select 1 from public.devices d where d.user_id = pe.id)
  )
  select jsonb_build_object(
    'users', (
      select count(*) from person g
      where not g.guest or not exists (
        select 1
        from device mine
        join device other on other.device = mine.device and other.user_id <> mine.user_id
        join person o on o.id = other.user_id
        where mine.user_id = g.id
          and (not o.guest or (o.created_at, o.id) < (g.created_at, g.id))
      )
    ),
    'interested', (select count(*) from public.site_interest),
    'you_interested', exists (select 1 from public.site_interest where user_id = auth.uid())
  );
$$;

revoke all on function public.note_device(text) from public, anon;
revoke all on function public.site_stats() from public;
grant execute on function public.note_device(text) to authenticated;
grant execute on function public.site_stats() to anon, authenticated;
