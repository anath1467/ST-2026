-- Count registered accounts plus estimated unique guests, not anonymous Auth rows.
-- Keep server-recorded network/browser hashes after sessions expire. Device hashes
-- provide additional links across sessions; no raw IP addresses are copied here.
create table public.noodler_session_devices (
  user_id uuid not null references auth.users on delete cascade,
  device text not null,
  primary key (user_id, device)
);
create index noodler_session_devices_device_idx on public.noodler_session_devices(device);
alter table public.noodler_session_devices enable row level security;
revoke all on public.noodler_session_devices from public, anon, authenticated;

create function public.noodler_session_key(p_ip inet, p_agent text)
returns text language sql immutable set search_path = public as $$
  -- Browser upgrades and IPv6 privacy addresses should not mint new people.
  -- Missing evidence must not merge unrelated visitors into a single device.
  select case when p_ip is not null and nullif(trim(p_agent), '') is not null then
    'network:' || md5(
      network(set_masklen(p_ip, case when family(p_ip) = 6 then 64 else 32 end))::text
      || '|' || regexp_replace(lower(trim(p_agent)), '[0-9]+([.][0-9]+)*', '#', 'g')
    ) end;
$$;
revoke all on function public.noodler_session_key(inet, text) from public, anon, authenticated;

insert into public.noodler_session_devices(user_id, device)
select distinct s.user_id, public.noodler_session_key(s.ip, s.user_agent)
from auth.sessions s
where public.noodler_session_key(s.ip, s.user_agent) is not null
on conflict do nothing;

-- Preserve note_device's existing hash for compatibility with legacy allowances.
create or replace function public.note_device(p_traits text)
returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  headers jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  ip text := trim(coalesce(
    nullif(headers ->> 'cf-connecting-ip', ''),
    nullif(split_part(headers ->> 'x-forwarded-for', ',', 1), ''),
    headers ->> 'x-real-ip', ''
  ));
begin
  if uid is null then raise exception 'Not signed in'; end if;
  insert into public.noodler_session_devices(user_id, device)
  select distinct uid, public.noodler_session_key(s.ip, s.user_agent)
  from auth.sessions s where s.user_id = uid
    and public.noodler_session_key(s.ip, s.user_agent) is not null
  on conflict do nothing;

  if (select count(*) from public.devices where user_id = uid) >= 20 then return; end if;
  insert into public.devices(user_id, device)
  values (uid, md5(ip || '|' || coalesce(headers ->> 'user-agent', '') || '|' || left(coalesce(p_traits, ''), 1000)))
  on conflict do nothing;
end;
$$;

create or replace function public.site_stats()
returns jsonb language sql stable security definer set search_path = public as $$
  with recursive person as (
    select id, is_anonymous is true as guest from auth.users
  ), device as (
    select user_id, 'traits:' || device as device from public.devices
    union
    select user_id, device from public.noodler_session_devices
    union
    -- Also covers a new session before note_device finishes, or if that RPC fails.
    select user_id, public.noodler_session_key(ip, user_agent) from auth.sessions
    where public.noodler_session_key(ip, user_agent) is not null
  ), reach(root, member) as (
    select user_id, user_id from device
    union
    select r.root, other.user_id from reach r
    join device mine on mine.user_id = r.member
    join device other on other.device = mine.device
  ), guest_group as (
    -- Transitive links handle a returning guest moving between known devices.
    select r.root, min(r.member::text) as representative,
      bool_or(not p.guest) as has_account
    from reach r join person p on p.id = r.member
    group by r.root
  )
  select jsonb_build_object(
    'users', (select count(*) from person where not guest)
      + (select count(distinct representative) from guest_group where not has_account),
    'interested', (select count(*) from public.site_interest),
    'you_interested', exists (select 1 from public.site_interest where user_id = auth.uid())
  );
$$;

revoke all on function public.note_device(text) from public, anon;
grant execute on function public.note_device(text) to authenticated;
revoke all on function public.site_stats() from public;
grant execute on function public.site_stats() to anon, authenticated;
