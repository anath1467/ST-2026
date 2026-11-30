-- Sound packs that can be bought with XP, like wallpapers. They go in the same catalogue and use the same
-- buy_cosmetic() rules. Which pack is in use is a device setting, so set_outfit() does not change.
--
-- The rows are generated from src/lib/cosmeticData.ts (node scripts/cosmetics-sql.mjs sound) and a test
-- checks the two agree. Change prices and unlock rules in both places together.

insert into public.cosmetic_catalog (id, slot, price, min_level, min_streak, min_goals, min_crams) values
  ('sfx-bubbles', 'sound', 450, 1, 0, 0, 0),
  ('sfx-woodblock', 'sound', 500, 1, 0, 0, 0),
  ('sfx-chiptune', 'sound', 600, 1, 0, 0, 0),
  ('sfx-chimes', 'sound', 1100, 3, 0, 0, 0),
  ('sfx-marimba', 'sound', 1200, 3, 0, 0, 0),
  ('sfx-koto', 'sound', 1400, 3, 0, 0, 0),
  ('sfx-arcade', 'sound', 2800, 6, 0, 0, 0),
  ('sfx-taiko', 'sound', 3200, 6, 0, 0, 0),
  ('sfx-glass', 'sound', 3600, 6, 0, 0, 0),
  ('sfx-synthwave', 'sound', 6500, 9, 0, 0, 0),
  ('sfx-laser', 'sound', 7200, 9, 0, 0, 0),
  ('sfx-orchestra', 'sound', 12000, 12, 14, 0, 0)
on conflict (id) do update set
  slot = excluded.slot,
  price = excluded.price,
  min_level = excluded.min_level,
  min_streak = excluded.min_streak,
  min_goals = excluded.min_goals,
  min_crams = excluded.min_crams;

-- Random gifts (redeem code and sign-up gift) hand out avatar items and wallpapers only, never sound packs.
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
    where slot not in ('wallpaper', 'sound') and not (id = any (owned))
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
