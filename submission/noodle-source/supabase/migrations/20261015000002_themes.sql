-- Themes: how the buttons, panels, top bar and colours look across the whole app. They can be bought with XP
-- like wallpapers and sound packs, and use the same catalogue and the same buy_cosmetic() rules. Which theme
-- is in use is a device setting, so set_outfit() does not change.
--
-- The rows are generated from src/lib/cosmeticData.ts (node scripts/cosmetics-sql.mjs skin) and a test checks
-- the two agree. Change prices and unlock rules in both places together.
--
-- This also records who owns every customisation for free, and keeps it that way. Those accounts hold the
-- 'all-cosmetics' feature, and anything added to the catalogue from now on is handed to them as it is added.

-- ---------------------------------------------------------------- owners get everything
-- Gives every account that holds 'all-cosmetics' whatever is in the catalogue and is not owned yet. Safe to
-- run again. Nothing here can be called from the app.
create or replace function public.grant_catalogue_to_owners()
returns void
language sql
security definer set search_path = public
as $$
  update public.profiles p
  set owned_cosmetics = (
    select coalesce(array_agg(distinct id order by id), '{}')
    from unnest(coalesce(p.owned_cosmetics, '{}') || (select coalesce(array_agg(c.id), '{}') from public.cosmetic_catalog c)) as id
  )
  where p.id in (select user_id from public.feature_access where feature = 'all-cosmetics')
    and exists (
      select 1 from public.cosmetic_catalog c where not (c.id = any (coalesce(p.owned_cosmetics, '{}')))
    );
$$;

revoke all on function public.grant_catalogue_to_owners() from public, anon, authenticated;

-- New catalogue rows go to the owners straight away.
create or replace function public.on_catalogue_insert()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.grant_catalogue_to_owners();
  return null;
end;
$$;

drop trigger if exists cosmetic_catalog_to_owners on public.cosmetic_catalog;
create trigger cosmetic_catalog_to_owners
  after insert on public.cosmetic_catalog
  for each statement execute function public.on_catalogue_insert();

-- And an account that is given 'all-cosmetics' later gets everything at once.
create or replace function public.on_all_cosmetics_access()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.feature = 'all-cosmetics' then
    perform public.grant_catalogue_to_owners();
  end if;
  return null;
end;
$$;

drop trigger if exists feature_access_all_cosmetics on public.feature_access;
create trigger feature_access_all_cosmetics
  after insert on public.feature_access
  for each row execute function public.on_all_cosmetics_access();

-- The owners: jaffacakeenjoyer, Nikhil17 and yassin, by their signed-in Google accounts (guest accounts that
-- share a name are not included).
insert into public.feature_access (user_id, feature)
select p.id, 'all-cosmetics'
from public.profiles p
join auth.users u on u.id = p.id and not coalesce(u.is_anonymous, false)
where p.display_name in ('jaffacakeenjoyer', 'Nikhil17', 'yassin')
on conflict do nothing;

-- ---------------------------------------------------------------- the themes
insert into public.cosmetic_catalog (id, slot, price, min_level, min_streak, min_goals, min_crams) values
  ('theme-matcha', 'skin', 600, 1, 0, 0, 0),
  ('theme-blush', 'skin', 650, 1, 0, 0, 0),
  ('theme-deepsea', 'skin', 700, 1, 0, 0, 0),
  ('theme-cloud', 'skin', 1500, 3, 0, 0, 0),
  ('theme-sunset', 'skin', 1700, 3, 0, 0, 0),
  ('theme-paper', 'skin', 1900, 3, 0, 0, 0),
  ('theme-terminal', 'skin', 3500, 6, 0, 0, 0),
  ('theme-arcade', 'skin', 3900, 6, 0, 0, 0),
  ('theme-neon', 'skin', 7000, 9, 0, 0, 0),
  ('theme-glass', 'skin', 7600, 9, 0, 0, 0),
  ('theme-gilded', 'skin', 15000, 12, 0, 30, 0)
on conflict (id) do update set
  slot = excluded.slot,
  price = excluded.price,
  min_level = excluded.min_level,
  min_streak = excluded.min_streak,
  min_goals = excluded.min_goals,
  min_crams = excluded.min_crams;

-- If the rows already existed, the trigger above did not fire for them, so hand them over here too.
select public.grant_catalogue_to_owners();

-- ---------------------------------------------------------------- random gifts
-- Random gifts (redeem code and sign-up gift) hand out avatar items and wallpapers only, never sound packs or themes.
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
    where slot not in ('wallpaper', 'sound', 'skin') and not (id = any (owned))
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
