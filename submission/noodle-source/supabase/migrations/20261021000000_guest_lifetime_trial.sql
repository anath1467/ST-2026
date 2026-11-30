-- Guest trial identity comes from Supabase's server-recorded session IP, never client traits/cookies.
-- IPv6 privacy addresses within a /64 share a network. No raw addresses are retained here.
-- Deliberately no auth.users FK: deleting/upgrading a guest must not erase the trial's spend.
create table public.guest_trial_networks (
  user_id uuid not null,
  network text not null,
  lease uuid,
  busy_until timestamptz,
  primary key (user_id, network)
);
create index guest_trial_network_idx on public.guest_trial_networks(network);
create table public.guest_trial_usage (
  usage_id bigint primary key,
  user_id uuid not null,
  cost_usd numeric not null,
  created_at timestamptz not null
);
create index guest_trial_usage_user_idx on public.guest_trial_usage(user_id);
alter table public.guest_trial_networks enable row level security;
alter table public.guest_trial_usage enable row level security;
revoke all on public.guest_trial_networks, public.guest_trial_usage from public, anon, authenticated;

create function public.register_guest_network(p_user uuid) returns void
language sql security definer set search_path = public as $$
  insert into public.guest_trial_networks(user_id, network)
  select distinct p_user, md5('noodle-guest-network:' ||
    network(set_masklen(s.ip, case when family(s.ip) = 6 then 64 else 32 end))::text)
  from auth.sessions s where s.user_id = p_user and s.ip is not null
  on conflict do nothing;
$$;
revoke all on function public.register_guest_network(uuid) from public, anon, authenticated;

-- Preserve known historical guest usage. Linked accounts' future paid/free usage is not charged to guests.
select public.register_guest_network(id) from auth.users where is_anonymous is true;
insert into public.guest_trial_usage
select a.id, a.user_id, a.cost_usd, a.created_at
from public.ai_usage a join auth.users u on u.id = a.user_id where u.is_anonymous is true;

create function public.record_guest_trial_usage() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists(select 1 from auth.users where id = new.user_id and is_anonymous is true) then
    perform public.register_guest_network(new.user_id);
    insert into public.guest_trial_usage values (new.id, new.user_id, new.cost_usd, new.created_at);
  end if;
  return new;
end;
$$;
revoke all on function public.record_guest_trial_usage() from public, anon, authenticated;
create trigger record_guest_trial after insert on public.ai_usage
for each row execute function public.record_guest_trial_usage();

create or replace function public.ai_user_budget(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  is_guest boolean;
  since_at timestamptz;
  result jsonb;
begin
  select is_anonymous into is_guest from auth.users where id = p_user;
  if not found then raise exception 'Account not found'; end if;
  if is_guest then
    perform public.register_guest_network(p_user);
    if not exists(select 1 from public.guest_trial_networks where user_id = p_user) then
      raise exception 'Guest network is not available';
    end if;
    -- DISTINCT prevents multiplying usage for guests seen on multiple matching networks.
    with pool as (
      select distinct other.user_id from public.guest_trial_networks mine
      join public.guest_trial_networks other on mine.network = other.network
      where mine.user_id = p_user
    )
    select jsonb_build_object(
      'cost_usd', coalesce(sum(a.cost_usd), 0),
      'requests_24h', count(*) filter(where a.created_at > now() - interval '24 hours'),
      'limit_gbp', 0.50, 'guest', true, 'policy_version', 2
    ) into result from public.guest_trial_usage a join pool p on p.user_id = a.user_id;
    return result;
  end if;
  since_at := greatest(date_trunc('month', now() at time zone 'utc') at time zone 'utc',
    coalesce((select usage_reset_at from public.ai_user_limits where user_id = p_user), '-infinity'::timestamptz));
  return jsonb_build_object(
    'cost_usd', coalesce((select sum(a.cost_usd) from public.ai_usage a
      where a.user_id = p_user and a.created_at >= since_at
      and not exists(select 1 from public.guest_trial_usage g where g.usage_id = a.id)), 0),
    'requests_24h', (select count(*) from public.ai_usage where user_id = p_user and created_at > greatest(since_at, now() - interval '24 hours')),
    'limit_gbp', (select monthly_limit_gbp from public.ai_user_limits where user_id = p_user),
    'guest', false, 'policy_version', 2
  );
end;
$$;
revoke all on function public.ai_user_budget(uuid) from public, anon, authenticated;
grant execute on function public.ai_user_budget(uuid) to service_role;

-- Serialize guest generations across app instances and private windows. A crashed request expires;
-- normal completion releases the lease after usage has been recorded.
create function public.claim_guest_trial(p_user uuid, p_limit_usd numeric, p_daily integer)
returns uuid language plpgsql security definer set search_path = public as $$
declare b jsonb; token uuid := gen_random_uuid();
begin
  perform pg_advisory_xact_lock(72661021);
  b := public.ai_user_budget(p_user);
  if not (b->>'guest')::boolean then raise exception 'Guest required'; end if;
  if (b->>'cost_usd')::numeric >= p_limit_usd or (b->>'requests_24h')::integer >= p_daily then return null; end if;
  if exists(
    select 1 from public.guest_trial_networks mine
    join public.guest_trial_networks other on mine.network = other.network
    where mine.user_id = p_user and other.busy_until > now()
  ) then return null; end if;
  update public.guest_trial_networks set lease = token, busy_until = now() + interval '2 minutes'
  where user_id = p_user;
  return token;
end;
$$;
create function public.release_guest_trial(p_lease uuid) returns void
language sql security definer set search_path = public as $$
  update public.guest_trial_networks set lease = null, busy_until = null where lease = p_lease;
$$;
revoke all on function public.claim_guest_trial(uuid,numeric,integer) from public, anon, authenticated;
revoke all on function public.release_guest_trial(uuid) from public, anon, authenticated;
grant execute on function public.claim_guest_trial(uuid,numeric,integer) to service_role;
grant execute on function public.release_guest_trial(uuid) to service_role;
