-- Already applied to the live project. The loop variable in set_outfit() was called "slot", the same as the catalogue
-- column, and qualifying it with the function name inside the query was read as a table ("missing FROM-clause entry").
-- Renamed so there is nothing to confuse. Projects set up from the earlier file need this; new ones already have it.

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

revoke all on function public.set_outfit(jsonb) from public, anon;
grant execute on function public.set_outfit(jsonb) to authenticated;
