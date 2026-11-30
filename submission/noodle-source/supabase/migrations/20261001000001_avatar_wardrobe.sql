-- Avatar items and wallpapers that can be bought with XP. They are paid for from the same pool as bowl
-- toppings: `xp` stays the lifetime total (level and leaderboard), `spent_xp` is everything spent.
--
-- The catalogue below is generated from src/lib/cosmeticData.ts (node scripts/cosmetics-sql.mjs) and a test
-- checks the two agree. Change prices and unlock rules in both places together.

create table if not exists public.cosmetic_catalog (
  id          text primary key,
  slot        text not null,
  price       integer not null check (price > 0),
  min_level   integer not null default 1,
  min_streak  integer not null default 0,
  min_goals   integer not null default 0,
  min_crams   integer not null default 0
);

alter table public.cosmetic_catalog enable row level security;

create policy "Anyone signed in can read the catalogue" on public.cosmetic_catalog
  for select to authenticated using (true);

insert into public.cosmetic_catalog (id, slot, price, min_level, min_streak, min_goals, min_crams) values
  ('hachimaki', 'hat', 250, 1, 0, 0, 0),
  ('sprout', 'hat', 300, 1, 0, 0, 0),
  ('beanie', 'hat', 350, 1, 0, 0, 0),
  ('kasa', 'hat', 400, 1, 0, 0, 0),
  ('party', 'hat', 650, 3, 0, 0, 0),
  ('toque', 'hat', 700, 3, 0, 0, 0),
  ('sakura', 'hat', 800, 3, 0, 0, 0),
  ('tophat', 'hat', 850, 3, 0, 0, 0),
  ('gradcap', 'hat', 900, 3, 0, 0, 0),
  ('halo', 'hat', 1600, 6, 0, 0, 0),
  ('horns', 'hat', 1700, 6, 0, 0, 0),
  ('wizard', 'hat', 1800, 6, 0, 0, 0),
  ('propeller', 'hat', 2000, 6, 0, 0, 0),
  ('ramenbowl', 'hat', 2300, 6, 0, 0, 0),
  ('pirate', 'hat', 4200, 9, 0, 0, 0),
  ('kabuto', 'hat', 4800, 9, 0, 10, 0),
  ('crown', 'hat', 9500, 12, 14, 0, 0),
  ('goldkabuto', 'hat', 14000, 12, 0, 30, 0),
  ('roundglasses', 'eyes', 300, 1, 0, 0, 0),
  ('shades', 'eyes', 700, 3, 0, 0, 0),
  ('monocle', 'eyes', 750, 3, 0, 0, 0),
  ('heartshades', 'eyes', 800, 3, 0, 0, 0),
  ('eyepatch', 'eyes', 1500, 6, 0, 0, 0),
  ('starshades', 'eyes', 1700, 6, 0, 0, 0),
  ('threed', 'eyes', 1900, 6, 0, 0, 0),
  ('goggles', 'eyes', 2000, 6, 0, 0, 0),
  ('visor', 'eyes', 4500, 9, 0, 0, 0),
  ('analyser', 'eyes', 5200, 9, 0, 0, 5),
  ('scarf', 'neck', 300, 1, 0, 0, 0),
  ('bowtie', 'neck', 350, 1, 0, 0, 0),
  ('bandana', 'neck', 400, 1, 0, 0, 0),
  ('bell', 'neck', 650, 3, 0, 0, 0),
  ('necktie', 'neck', 700, 3, 0, 0, 0),
  ('lei', 'neck', 900, 3, 0, 0, 0),
  ('noodlescarf', 'neck', 2200, 6, 0, 0, 0),
  ('medal', 'neck', 2600, 6, 0, 5, 0),
  ('chain', 'neck', 5000, 9, 0, 0, 0),
  ('pendant', 'neck', 6000, 9, 7, 0, 0),
  ('peach', 'backdrop', 250, 1, 0, 0, 0),
  ('mint', 'backdrop', 250, 1, 0, 0, 0),
  ('stripes', 'backdrop', 350, 1, 0, 0, 0),
  ('checker', 'backdrop', 400, 1, 0, 0, 0),
  ('dusk', 'backdrop', 700, 3, 0, 0, 0),
  ('stars', 'backdrop', 900, 3, 0, 0, 0),
  ('waves', 'backdrop', 950, 3, 0, 0, 0),
  ('steam', 'backdrop', 1800, 6, 0, 0, 0),
  ('fuji', 'backdrop', 2200, 6, 0, 0, 0),
  ('rain', 'backdrop', 2500, 6, 0, 0, 0),
  ('city', 'backdrop', 5500, 9, 0, 0, 0),
  ('aurora', 'backdrop', 11000, 12, 14, 0, 0),
  ('bronze', 'frame', 300, 1, 0, 0, 0),
  ('silver', 'frame', 800, 3, 0, 0, 0),
  ('sakuraring', 'frame', 900, 3, 0, 0, 0),
  ('gold', 'frame', 2200, 6, 0, 0, 0),
  ('neonring', 'frame', 4500, 9, 0, 0, 0),
  ('rainbow', 'frame', 5500, 9, 0, 0, 0),
  ('flames', 'frame', 10000, 12, 30, 0, 0),
  ('diamond', 'frame', 12000, 12, 0, 40, 0),
  ('sparkles', 'aura', 800, 3, 0, 0, 0),
  ('notes', 'aura', 850, 3, 0, 0, 0),
  ('hearts', 'aura', 900, 3, 0, 0, 0),
  ('bubbles', 'aura', 1700, 6, 0, 0, 0),
  ('snow', 'aura', 1800, 6, 0, 0, 0),
  ('petals', 'aura', 2000, 6, 0, 0, 0),
  ('embers', 'aura', 5000, 9, 0, 0, 0),
  ('lightning', 'aura', 5800, 9, 0, 0, 0),
  ('ember', 'colour', 400, 1, 0, 0, 0),
  ('ocean', 'colour', 400, 1, 0, 0, 0),
  ('forest', 'colour', 800, 3, 0, 0, 0),
  ('grape', 'colour', 800, 3, 0, 0, 0),
  ('blossom', 'colour', 900, 3, 0, 0, 0),
  ('ghost', 'colour', 1900, 6, 0, 0, 0),
  ('midnight', 'colour', 2200, 6, 0, 0, 0),
  ('neon', 'colour', 4800, 9, 0, 0, 0),
  ('gilded', 'colour', 5200, 9, 0, 0, 0),
  ('wp-gradient-cotton', 'wallpaper', 500, 1, 0, 0, 0),
  ('wp-gradient-ocean', 'wallpaper', 500, 1, 0, 0, 0),
  ('wp-gradient-smoke', 'wallpaper', 600, 1, 0, 0, 0),
  ('wp-snow', 'wallpaper', 600, 1, 0, 0, 0),
  ('wp-bubbles-ocean', 'wallpaper', 650, 1, 0, 0, 0),
  ('wp-bubbles-soda', 'wallpaper', 700, 1, 0, 0, 0),
  ('wp-clouds-sunny', 'wallpaper', 700, 1, 0, 0, 0),
  ('wp-confetti', 'wallpaper', 750, 1, 0, 0, 0),
  ('wp-stars-deep', 'wallpaper', 800, 1, 0, 0, 0),
  ('wp-hex', 'wallpaper', 800, 1, 0, 0, 0),
  ('wp-autumn', 'wallpaper', 1200, 3, 0, 0, 0),
  ('wp-gradient-haze', 'wallpaper', 1300, 3, 0, 0, 0),
  ('wp-clouds-pink', 'wallpaper', 1300, 3, 0, 0, 0),
  ('wp-bubbles-soap', 'wallpaper', 1400, 3, 0, 0, 0),
  ('wp-stars-meteor', 'wallpaper', 1500, 3, 0, 0, 0),
  ('wp-wave-sunset', 'wallpaper', 1500, 3, 0, 0, 0),
  ('wp-wave-mint', 'wallpaper', 1600, 3, 0, 0, 0),
  ('wp-mountain-alpine', 'wallpaper', 1700, 3, 0, 0, 0),
  ('wp-fireflies', 'wallpaper', 1700, 3, 0, 0, 0),
  ('wp-triangles', 'wallpaper', 1800, 3, 0, 0, 0),
  ('wp-bubbles-champagne', 'wallpaper', 1800, 3, 0, 0, 0),
  ('wp-glitter', 'wallpaper', 1900, 3, 0, 0, 0),
  ('wp-ash', 'wallpaper', 1900, 3, 0, 0, 0),
  ('wp-mountain-desert', 'wallpaper', 2000, 3, 0, 0, 0),
  ('wp-gradient-toxic', 'wallpaper', 3100, 6, 0, 0, 0),
  ('wp-stars-constellation', 'wallpaper', 3200, 6, 0, 0, 0),
  ('wp-plankton', 'wallpaper', 3300, 6, 0, 0, 0),
  ('wp-matrix', 'wallpaper', 3400, 6, 0, 0, 0),
  ('wp-cipher', 'wallpaper', 3400, 6, 0, 0, 0),
  ('wp-lava', 'wallpaper', 3600, 6, 0, 0, 0),
  ('wp-orbits', 'wallpaper', 3700, 6, 0, 0, 0),
  ('wp-vapor', 'wallpaper', 3800, 6, 0, 0, 0),
  ('wp-mountain-arctic', 'wallpaper', 3900, 6, 0, 0, 0),
  ('wp-synth', 'wallpaper', 4000, 6, 0, 0, 0),
  ('wp-jellyfish', 'wallpaper', 4200, 6, 0, 0, 0),
  ('wp-storm', 'wallpaper', 4400, 6, 0, 0, 0),
  ('wp-wave-midnight', 'wallpaper', 3000, 6, 0, 0, 0),
  ('wp-aurora-north', 'wallpaper', 3500, 6, 0, 0, 0),
  ('wp-stars-warp', 'wallpaper', 6000, 9, 0, 0, 0),
  ('wp-aurora-violet', 'wallpaper', 6500, 9, 0, 0, 0),
  ('wp-tron', 'wallpaper', 6800, 9, 0, 0, 0),
  ('wp-grid-orange', 'wallpaper', 6800, 9, 0, 0, 0),
  ('wp-redalert', 'wallpaper', 7200, 9, 0, 0, 0),
  ('wp-goldcode', 'wallpaper', 7800, 9, 0, 0, 0),
  ('wp-wave-lava', 'wallpaper', 8200, 9, 0, 0, 0),
  ('wp-monsoon', 'wallpaper', 8600, 9, 0, 0, 0),
  ('wp-aurora-solar', 'wallpaper', 13000, 12, 14, 0, 0),
  ('wp-glitchpink', 'wallpaper', 14000, 12, 0, 25, 0),
  ('wp-nebula', 'wallpaper', 16000, 12, 21, 0, 0),
  ('wp-eclipse', 'wallpaper', 18000, 12, 0, 50, 0)
on conflict (id) do update set
  slot = excluded.slot,
  price = excluded.price,
  min_level = excluded.min_level,
  min_streak = excluded.min_streak,
  min_goals = excluded.min_goals,
  min_crams = excluded.min_crams;

alter table public.profiles
  add column if not exists owned_cosmetics text[] not null default '{}',
  add column if not exists avatar_outfit jsonb not null default '{}';

-- Buying: checks the price and every unlock rule on the server. Players cannot edit these columns directly,
-- because profile updates are only granted per column (display_name, daily_goal, interests).
create or replace function public.buy_cosmetic(p_id text)
returns public.profiles
language plpgsql
security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  prof public.profiles;
  item public.cosmetic_catalog;
  lvl integer;
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;

  select * into item from public.cosmetic_catalog where id = p_id;
  if not found then
    raise exception 'That item does not exist.';
  end if;

  select * into prof from public.profiles where id = uid for update;
  if not found then
    raise exception 'No profile yet';
  end if;
  if p_id = any (prof.owned_cosmetics) then
    raise exception 'You already own that.';
  end if;

  -- Level from lifetime XP: the most n with 50 * n * (n - 1) <= xp. Same as levelFromXp() in progress.ts.
  lvl := floor((1 + sqrt(1 + 4 * prof.xp / 50.0)) / 2);
  if lvl < item.min_level then
    raise exception 'Reach level % first.', item.min_level;
  end if;
  if prof.longest_streak < item.min_streak then
    raise exception 'Reach a %-day streak first.', item.min_streak;
  end if;
  if prof.goal_days < item.min_goals then
    raise exception 'Hit your daily goal % times first.', item.min_goals;
  end if;
  if prof.crams_completed < item.min_crams then
    raise exception 'Finish % Instant Ramen crams first.', item.min_crams;
  end if;
  if prof.xp - prof.spent_xp < item.price then
    raise exception 'You need % more XP for that.', item.price - (prof.xp - prof.spent_xp);
  end if;

  update public.profiles
  set spent_xp = spent_xp + item.price,
      owned_cosmetics = array_append(owned_cosmetics, p_id)
  where id = uid
  returning * into prof;

  return prof;
end;
$$;

-- Wearing: every item must be real, sit in the slot it is given for, and be owned.
create or replace function public.set_outfit(p_outfit jsonb)
returns public.profiles
language plpgsql
security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  prof public.profiles;
  worn jsonb := '{}';
  slot_name text;
  item_id text;
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;

  select * into prof from public.profiles where id = uid for update;
  if not found then
    raise exception 'No profile yet';
  end if;

  foreach slot_name in array array['hat', 'eyes', 'neck', 'backdrop', 'frame', 'aura', 'colour'] loop
    item_id := p_outfit ->> slot_name;
    if item_id is null or item_id = '' then
      continue;
    end if;
    if not exists (select 1 from public.cosmetic_catalog c where c.id = item_id and c.slot = slot_name) then
      raise exception 'That does not go there.';
    end if;
    if not (item_id = any (prof.owned_cosmetics)) then
      raise exception 'You do not own that yet.';
    end if;
    worn := worn || jsonb_build_object(slot_name, item_id);
  end loop;

  update public.profiles set avatar_outfit = worn where id = uid returning * into prof;
  return prof;
end;
$$;

revoke all on function public.buy_cosmetic(text) from public, anon;
revoke all on function public.set_outfit(jsonb) from public, anon;
grant execute on function public.buy_cosmetic(text) to authenticated;
grant execute on function public.set_outfit(jsonb) to authenticated;
