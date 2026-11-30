-- Re-applies the atmosphere wallpapers and themes and hands them to the all-cosmetics owners. 20261021000001_atmospheres.sql
-- shares its version number with another migration, so it may never have run. Safe to run again.
insert into public.cosmetic_catalog (id, slot, price, min_level, min_streak, min_goals, min_crams) values
  ('wp-orbital-garden', 'wallpaper', 800, 1, 0, 0, 0),
  ('theme-orbital-garden', 'skin', 800, 1, 0, 0, 0),
  ('wp-clockwork', 'wallpaper', 825, 1, 0, 0, 0),
  ('theme-clockwork', 'skin', 825, 1, 0, 0, 0),
  ('wp-crystal-cavern', 'wallpaper', 850, 1, 0, 0, 0),
  ('theme-crystal-cavern', 'skin', 850, 1, 0, 0, 0),
  ('wp-paper-sea', 'wallpaper', 875, 1, 0, 0, 0),
  ('theme-paper-sea', 'skin', 875, 1, 0, 0, 0),
  ('wp-dream-railway', 'wallpaper', 900, 1, 0, 0, 0),
  ('theme-dream-railway', 'skin', 900, 1, 0, 0, 0),
  ('wp-bamboo-moon', 'wallpaper', 925, 1, 0, 0, 0),
  ('theme-bamboo-moon', 'skin', 925, 1, 0, 0, 0),
  ('wp-floating-islands', 'wallpaper', 950, 1, 0, 0, 0),
  ('theme-floating-islands', 'skin', 950, 1, 0, 0, 0),
  ('wp-prism-rain', 'wallpaper', 975, 1, 0, 0, 0),
  ('theme-prism-rain', 'skin', 975, 1, 0, 0, 0),
  ('wp-living-reef', 'wallpaper', 1000, 1, 0, 0, 0),
  ('theme-living-reef', 'skin', 1000, 1, 0, 0, 0),
  ('wp-celestial-library', 'wallpaper', 1025, 1, 0, 0, 0),
  ('theme-celestial-library', 'skin', 1025, 1, 0, 0, 0)
on conflict (id) do update set slot=excluded.slot, price=excluded.price, min_level=excluded.min_level, min_streak=excluded.min_streak, min_goals=excluded.min_goals, min_crams=excluded.min_crams;
select public.grant_catalogue_to_owners();
