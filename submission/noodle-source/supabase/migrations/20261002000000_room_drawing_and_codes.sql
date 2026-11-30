-- Lecture Rooms: drawing on slides, and a short code to join with.

-- ---------------------------------------------------------------- drawing
-- One row per finished stroke. Points are [x, y] pairs as fractions of the slide, so a stroke
-- looks the same at any size. Width is in units of a slide drawn 1000 wide.
create table if not exists public.room_strokes (
  id           uuid primary key default gen_random_uuid(),
  room_id      uuid not null references public.rooms on delete cascade,
  author_id    uuid not null default auth.uid() references auth.users on delete cascade,
  author_name  text not null check (char_length(author_name) between 1 and 40),
  page         integer not null check (page between 0 and 500),
  kind         text not null check (kind in ('pen', 'highlighter', 'line', 'arrow', 'rect', 'ellipse')),
  style        text not null default 'solid' check (style in ('solid', 'dashed', 'dotted', 'neon', 'rainbow')),
  color        text not null default '#2563eb' check (color ~ '^#[0-9a-fA-F]{6}$'),
  width        real not null default 4 check (width between 1 and 60),
  points       jsonb not null check (jsonb_typeof(points) = 'array' and jsonb_array_length(points) between 1 and 800),
  created_at   timestamptz not null default now()
);
create index if not exists room_strokes_room_idx on public.room_strokes (room_id, page, created_at);
create index if not exists room_strokes_author_idx on public.room_strokes (author_id);

-- A room cannot grow without limit.
create or replace function public.cap_room_strokes()
returns trigger
language plpgsql
as $$
begin
  if (select count(*) from public.room_strokes where room_id = new.room_id) >= 4000 then
    raise exception 'This room has reached its drawing limit. Clear some ink first.';
  end if;
  return new;
end;
$$;

drop trigger if exists room_strokes_cap on public.room_strokes;
create trigger room_strokes_cap
  before insert on public.room_strokes
  for each row execute function public.cap_room_strokes();

alter table public.room_strokes enable row level security;

create policy "Members read strokes" on public.room_strokes
  for select to authenticated using (public.is_room_member(room_id));
create policy "Members draw" on public.room_strokes
  for insert to authenticated with check (author_id = auth.uid() and public.is_room_member(room_id));
create policy "Authors or hosts erase strokes" on public.room_strokes
  for delete to authenticated using (author_id = auth.uid() or public.is_room_owner(room_id));
-- Strokes are never edited, only drawn and erased.
revoke update on public.room_strokes from authenticated, anon;

alter publication supabase_realtime add table public.room_strokes;

-- ---------------------------------------------------------------- short join codes
-- Six characters from an alphabet with no look-alikes (no 0/O or 1/I). The long invite code
-- keeps working, so links already sent do not break.
create or replace function public.new_room_code()
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea;
  c text;
  i integer;
begin
  loop
    bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    c := '';
    for i in 0..5 loop
      -- 256 is a multiple of 32, so taking the remainder adds no bias.
      c := c || substr(alphabet, 1 + (get_byte(bytes, i) % 32), 1);
    end loop;
    exit when not exists (select 1 from public.room_invites ri where ri.short_code = c);
  end loop;
  return c;
end;
$$;

alter table public.room_invites add column if not exists short_code text;

-- Existing rooms get a code one at a time, so two cannot collide.
do $$
declare
  r record;
begin
  for r in select room_id from public.room_invites where short_code is null loop
    update public.room_invites set short_code = public.new_room_code() where room_id = r.room_id;
  end loop;
end;
$$;

alter table public.room_invites alter column short_code set default public.new_room_code();
alter table public.room_invites alter column short_code set not null;
create unique index if not exists room_invites_short_code_idx on public.room_invites (short_code);

-- "New link" changes the long code. The short one changes with it, so the old one stops working too.
create or replace function public.rotate_short_code()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.code is distinct from old.code then
    new.short_code := public.new_room_code();
  end if;
  return new;
end;
$$;

drop trigger if exists room_invite_rotate on public.room_invites;
create trigger room_invite_rotate
  before update on public.room_invites
  for each row execute function public.rotate_short_code();

-- ---------------------------------------------------------------- guessing guard
-- A short code can be guessed, so each person gets a handful of wrong tries before a pause.
create table if not exists public.room_code_misses (
  user_id uuid not null,
  at      timestamptz not null default now()
);
create index if not exists room_code_misses_idx on public.room_code_misses (user_id, at);
alter table public.room_code_misses enable row level security;
revoke all on public.room_code_misses from public, anon, authenticated;

-- Finds the room for either kind of code. Returns null for a wrong code and remembers the miss.
create or replace function public.room_by_code(p_code text)
returns uuid
language plpgsql
volatile
security definer set search_path = public
as $$
declare
  rid uuid;
  clean text;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  delete from public.room_code_misses where at < now() - interval '1 hour';
  if (select count(*) from public.room_code_misses m where m.user_id = auth.uid() and m.at > now() - interval '10 minutes') >= 12 then
    raise exception 'Too many wrong codes. Wait a few minutes and try again.';
  end if;
  clean := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  select i.room_id into rid
  from public.room_invites i
  where i.code = coalesce(p_code, '') or i.short_code = clean;
  if rid is null then
    insert into public.room_code_misses (user_id) values (auth.uid());
  end if;
  return rid;
end;
$$;

revoke all on function public.room_by_code(text) from public, anon, authenticated;

create or replace function public.room_preview(p_code text)
returns table (room_id uuid, title text, host_name text, members integer)
language plpgsql
volatile
security definer set search_path = public
as $$
declare
  rid uuid;
begin
  rid := public.room_by_code(p_code);
  if rid is null then
    return;
  end if;
  return query
    select r.id, r.title, h.display_name, (select count(*)::integer from public.room_members m where m.room_id = r.id)
    from public.rooms r
    left join public.room_members h on h.room_id = r.id and h.user_id = r.owner_id
    where r.id = rid;
end;
$$;

-- Returns null, rather than raising, for a wrong code, so the miss above is kept.
create or replace function public.join_room(p_code text, p_name text, p_color text default '#2563eb')
returns uuid
language plpgsql
volatile
security definer set search_path = public
as $$
declare
  rid uuid;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  rid := public.room_by_code(p_code);
  if rid is null then
    return null;
  end if;
  insert into public.room_members (room_id, user_id, display_name, color)
  values (
    rid,
    auth.uid(),
    left(coalesce(nullif(trim(p_name), ''), 'Classmate'), 40),
    case when p_color ~ '^#[0-9a-fA-F]{6}$' then p_color else '#2563eb' end
  )
  on conflict (room_id, user_id) do update set display_name = excluded.display_name;
  return rid;
end;
$$;

revoke all on function public.room_preview(text) from public, anon;
revoke all on function public.join_room(text, text, text) from public, anon;
grant execute on function public.room_preview(text) to authenticated;
grant execute on function public.join_room(text, text, text) to authenticated;
