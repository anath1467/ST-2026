-- More themes, in the same catalogue and under the same buy_cosmetic() rules as the first set
-- (20261015000002_themes.sql). The rows are generated from src/lib/cosmeticData.ts
-- (node scripts/cosmetics-sql.mjs skin) and a test checks the two agree.
--
-- Accounts that hold 'all-cosmetics' are given each new row by the trigger that migration added, so they own
-- these as soon as they are inserted.

insert into public.cosmetic_catalog (id, slot, price, min_level, min_streak, min_goals, min_crams) values
  ('theme-contrast', 'skin', 500, 1, 0, 0, 0),
  ('theme-lavender', 'skin', 600, 1, 0, 0, 0),
  ('theme-coral', 'skin', 700, 1, 0, 0, 0),
  ('theme-graphite', 'skin', 1500, 3, 0, 0, 0),
  ('theme-bubble', 'skin', 1600, 3, 0, 0, 0),
  ('theme-library', 'skin', 1800, 3, 0, 0, 0),
  ('theme-blueprint', 'skin', 3600, 6, 0, 0, 0),
  ('theme-ember', 'skin', 3800, 6, 0, 0, 0),
  ('theme-vapor', 'skin', 4000, 6, 0, 0, 0),
  ('theme-aurora', 'skin', 7200, 9, 0, 0, 0),
  ('theme-cyber', 'skin', 7800, 9, 0, 0, 0),
  ('theme-holo', 'skin', 16000, 12, 21, 0, 0)
on conflict (id) do update set
  slot = excluded.slot,
  price = excluded.price,
  min_level = excluded.min_level,
  min_streak = excluded.min_streak,
  min_goals = excluded.min_goals,
  min_crams = excluded.min_crams;

-- If the rows already existed, the trigger did not fire for them, so hand them over here too.
select public.grant_catalogue_to_owners();
