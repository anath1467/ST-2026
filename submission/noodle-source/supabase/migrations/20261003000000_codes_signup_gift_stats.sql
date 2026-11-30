-- Free cosmetics (a redeem code and a Google sign-up gift), plus the public user counter and "interested" button.
--
-- Free items are picked at random on the server from the catalogue items the player does not own yet, so the
-- browser cannot choose them. Both gifts need a signed-in Google account (not an anonymous guest) and can be
-- used once per account. The code itself is only stored here, in the function.

-- ---------------------------------------------------------------- one-time gifts
create table if not exists public.code_redemptions (
  user_id     uuid not null references auth.users on delete cascade,
  code        text not null,
  created_at  timestamptz not null default now(),
  primary key (user_id, code)
);

-- Nobody reads or writes this directly. The functions below run as their owner.
alter table public.code_redemptions enable row level security;
revoke all on public.code_redemptions from anon, authenticated;

-- ---------------------------------------------------------------- interest
create table if not exists public.site_interest (
  user_id     uuid primary key references auth.users on delete cascade,
  created_at  timestamptz not null default now()
);

alter table public.site_interest enable row level security;
revoke all on public.site_interest from anon, authenticated;

-- ---------------------------------------------------------------- random gifts
-- Gives a player some random items they do not own yet: p_avatar avatar items and p_wallpapers wallpapers.
create or replace function public.grant_random_cosmetics(p_uid uuid, p_avatar integer, p_wallpapers integer)
returns text[]
language plpgsql
security definer set search_path = public
as $$
declare
  owned text[];
  picked text[];
  gift text[] := '{}';
begin
  select owned_cosmetics into owned from public.profiles where id = p_uid;
  owned := coalesce(owned, '{}');

  select coalesce(array_agg(id), '{}') into picked from (
    select id from public.cosmetic_catalog
    where slot <> 'wallpaper' and not (id = any (owned))
    order by random() limit p_avatar
  ) a;
  gift := gift || picked;

  select coalesce(array_agg(id), '{}') into picked from (
    select id from public.cosmetic_catalog
    where slot = 'wallpaper' and not (id = any (owned))
    order by random() limit p_wallpapers
  ) w;
  gift := gift || picked;

  if cardinality(gift) > 0 then
    update public.profiles set owned_cosmetics = owned_cosmetics || gift where id = p_uid;
  end if;
  return gift;
end;
$$;

revoke all on function public.grant_random_cosmetics(uuid, integer, integer) from public, anon, authenticated;

-- ---------------------------------------------------------------- redeem a code
create or replace function public.redeem_code(p_code text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  prof public.profiles;
  gift text[];
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'Sign in with Google to redeem codes.';
  end if;
  if code <> 'YASSINMEDLIFE' then
    raise exception 'That code is not valid.';
  end if;

  select * into prof from public.profiles where id = uid for update;
  if not found then
    raise exception 'No profile yet';
  end if;

  insert into public.code_redemptions (user_id, code) values (uid, code) on conflict do nothing;
  if not found then
    raise exception 'You have already used that code.';
  end if;

  gift := public.grant_random_cosmetics(uid, 5, 5);
  select * into prof from public.profiles where id = uid;
  return jsonb_build_object('profile', to_jsonb(prof), 'granted', to_jsonb(gift));
end;
$$;

-- ---------------------------------------------------------------- sign-up gift
-- Called after every Google sign-in. Gives the gift the first time and does nothing after that, so it is safe
-- to call again. Guests get nothing: the gift is for signing up.
create or replace function public.claim_signup_gift()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  prof public.profiles;
  gift text[] := '{}';
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;

  select * into prof from public.profiles where id = uid for update;
  if not found then
    raise exception 'No profile yet';
  end if;

  if not coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    insert into public.code_redemptions (user_id, code) values (uid, '#signup') on conflict do nothing;
    if found then
      gift := public.grant_random_cosmetics(uid, 10, 10);
      select * into prof from public.profiles where id = uid;
    end if;
  end if;

  return jsonb_build_object('profile', to_jsonb(prof), 'granted', to_jsonb(gift));
end;
$$;

-- ---------------------------------------------------------------- counter and interest
create or replace function public.site_stats()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'interested', (select count(*) from public.site_interest),
    'you_interested', exists (select 1 from public.site_interest where user_id = auth.uid())
  );
$$;

create or replace function public.express_interest()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  insert into public.site_interest (user_id) values (auth.uid()) on conflict do nothing;
  return public.site_stats();
end;
$$;

revoke all on function public.redeem_code(text) from public, anon;
revoke all on function public.claim_signup_gift() from public, anon;
revoke all on function public.express_interest() from public, anon;
revoke all on function public.site_stats() from public;
grant execute on function public.redeem_code(text) to authenticated;
grant execute on function public.claim_signup_gift() to authenticated;
grant execute on function public.express_interest() to authenticated;
grant execute on function public.site_stats() to anon, authenticated;
