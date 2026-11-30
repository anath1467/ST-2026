-- Bowl ingredients can be bought with XP. `xp` stays the lifetime total (level and leaderboard),
-- `spent_xp` is what has gone on ingredients, and XP to spend is xp - spent_xp.
alter table public.profiles
  add column if not exists spent_xp integer not null default 0 check (spent_xp >= 0),
  add column if not exists owned_ingredients text[] not null default '{}';

-- Players cannot edit these columns directly (update is granted per column), so prices are
-- enforced here. The prices repeat PRICES in src/lib/progress.ts.
create or replace function public.buy_ingredient(p_id text)
returns public.profiles
language plpgsql
security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  prof public.profiles;
  price integer;
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;

  price := case p_id
    when 'scallions' then 30
    when 'egg' then 60
    when 'naruto' then 90
    when 'nori' then 120
    when 'corn' then 150
    when 'menma' then 180
    when 'chashu' then 240
    when 'chili' then 300
    when 'sesame' then 360
    else null
  end;
  if price is null then
    raise exception 'That ingredient does not exist.';
  end if;

  select * into prof from public.profiles where id = uid for update;
  if not found then
    raise exception 'No profile yet';
  end if;
  if p_id = any (prof.owned_ingredients) then
    raise exception 'You already have that ingredient.';
  end if;
  if prof.xp - prof.spent_xp < price then
    raise exception 'You need % more XP for that.', price - (prof.xp - prof.spent_xp);
  end if;

  update public.profiles
  set spent_xp = spent_xp + price,
      owned_ingredients = array_append(owned_ingredients, p_id)
  where id = uid
  returning * into prof;

  return prof;
end;
$$;

revoke all on function public.buy_ingredient(text) from public, anon;
grant execute on function public.buy_ingredient(text) to authenticated;
