-- Row locking prevents simultaneous appends from losing material. RLS remains in force.
create or replace function public.append_study_notes(p_id uuid, p_extra text)
returns setof public.study_sets language plpgsql security invoker set search_path = public as $$
declare current_notes text; combined text;
begin
  if p_extra is null or length(btrim(p_extra)) = 0 then raise exception 'Add some text first.'; end if;
  select notes into current_notes from public.study_sets where id = p_id and user_id = auth.uid() for update;
  if not found then raise exception 'Study set not found.'; end if;
  combined := rtrim(current_notes) || E'\n\n' || btrim(p_extra);
  if char_length(combined) > 60000 then raise exception 'This set is full. Add a shorter extract or make another set.'; end if;
  return query update public.study_sets set notes = combined, updated_at = now()
    where id = p_id and user_id = auth.uid() returning *;
end;
$$;
revoke all on function public.append_study_notes(uuid, text) from public;
grant execute on function public.append_study_notes(uuid, text) to authenticated;
