-- Lecture Rooms: classmates the host invites annotate the same lecture together, live.
-- Only the host sees the invite code. Everyone else gets in through join_room(code).

-- ---------------------------------------------------------------- tables
create table if not exists public.rooms (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users on delete cascade,
  set_id      uuid references public.study_sets on delete set null,
  title       text not null check (char_length(title) between 1 and 120),
  notes       text not null default '' check (char_length(notes) <= 60000),
  -- Text of each page or slide, so AI notes and text-only lectures work without the file.
  pages       jsonb not null default '[]'::jsonb,
  file_name   text check (char_length(file_name) <= 200),
  file_path   text,
  created_at  timestamptz not null default now()
);
create index if not exists rooms_owner_idx on public.rooms (owner_id, created_at desc);

create table if not exists public.room_members (
  room_id      uuid not null references public.rooms on delete cascade,
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  color        text not null default '#2563eb' check (color ~ '^#[0-9a-fA-F]{6}$'),
  joined_at    timestamptz not null default now(),
  primary key (room_id, user_id)
);
create index if not exists room_members_user_idx on public.room_members (user_id);

create table if not exists public.room_invites (
  room_id  uuid primary key references public.rooms on delete cascade,
  code     text not null unique default replace(gen_random_uuid()::text, '-', '')
);

create table if not exists public.room_notes (
  id           uuid primary key default gen_random_uuid(),
  room_id      uuid not null references public.rooms on delete cascade,
  author_id    uuid not null default auth.uid() references auth.users on delete cascade,
  author_name  text not null check (char_length(author_name) between 1 and 40),
  color        text not null default '#2563eb' check (color ~ '^#[0-9a-fA-F]{6}$'),
  page         integer not null check (page between 0 and 500),
  x            real not null check (x between 0 and 1),
  y            real not null check (y between 0 and 1),
  body         text not null check (char_length(body) between 1 and 500),
  ai           boolean not null default false,
  created_at   timestamptz not null default now()
);
create index if not exists room_notes_room_idx on public.room_notes (room_id, page);
create index if not exists room_notes_author_idx on public.room_notes (author_id);

create table if not exists public.room_note_votes (
  note_id  uuid not null references public.room_notes on delete cascade,
  room_id  uuid not null references public.rooms on delete cascade,
  user_id  uuid not null default auth.uid() references auth.users on delete cascade,
  primary key (note_id, user_id)
);
create index if not exists room_note_votes_room_idx on public.room_note_votes (room_id);
create index if not exists room_note_votes_user_idx on public.room_note_votes (user_id);

-- ---------------------------------------------------------------- helpers
-- Security definer so policies can check membership without recursing through RLS.
create or replace function public.is_room_member(p_room uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.room_members where room_id = p_room and user_id = auth.uid());
$$;

create or replace function public.is_room_owner(p_room uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.rooms where id = p_room and owner_id = auth.uid());
$$;

revoke all on function public.is_room_member(uuid) from public, anon;
revoke all on function public.is_room_owner(uuid) from public, anon;
grant execute on function public.is_room_member(uuid) to authenticated;
grant execute on function public.is_room_owner(uuid) to authenticated;

-- The host joins their own room and gets an invite code as soon as it exists.
create or replace function public.handle_new_room()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.room_members (room_id, user_id, display_name, color)
  values (
    new.id,
    new.owner_id,
    coalesce((select left(display_name, 40) from public.profiles where id = new.owner_id), 'Host'),
    '#db2777'
  );
  insert into public.room_invites (room_id) values (new.id);
  return new;
end;
$$;
revoke all on function public.handle_new_room() from public, anon, authenticated;

drop trigger if exists on_room_created on public.rooms;
create trigger on_room_created
  after insert on public.rooms
  for each row execute function public.handle_new_room();

-- ---------------------------------------------------------------- row level security
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.room_invites enable row level security;
alter table public.room_notes enable row level security;
alter table public.room_note_votes enable row level security;

create policy "Members read rooms" on public.rooms
  for select to authenticated using (owner_id = auth.uid() or public.is_room_member(id));
create policy "Create own rooms" on public.rooms
  for insert to authenticated with check (owner_id = auth.uid());
create policy "Hosts edit rooms" on public.rooms
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "Hosts delete rooms" on public.rooms
  for delete to authenticated using (owner_id = auth.uid());

create policy "Members see each other" on public.room_members
  for select to authenticated using (public.is_room_member(room_id));
create policy "Members rename themselves" on public.room_members
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
-- Members may leave; hosts may remove anyone but themselves.
create policy "Leave or remove members" on public.room_members
  for delete to authenticated using (
    (user_id = auth.uid() and not public.is_room_owner(room_id))
    or (public.is_room_owner(room_id) and user_id <> auth.uid())
  );
revoke update on public.room_members from authenticated, anon;
grant update (display_name, color) on public.room_members to authenticated;

create policy "Hosts read invites" on public.room_invites
  for select to authenticated using (public.is_room_owner(room_id));
create policy "Hosts reset invites" on public.room_invites
  for update to authenticated using (public.is_room_owner(room_id)) with check (public.is_room_owner(room_id));
revoke update on public.room_invites from authenticated, anon;
grant update (code) on public.room_invites to authenticated;

create policy "Members read notes" on public.room_notes
  for select to authenticated using (public.is_room_member(room_id));
-- Only the host can post notes marked as Noodly's (the AI annotations they share).
create policy "Members add notes" on public.room_notes
  for insert to authenticated with check (
    author_id = auth.uid() and public.is_room_member(room_id) and (not ai or public.is_room_owner(room_id))
  );
create policy "Authors edit notes" on public.room_notes
  for update to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy "Authors or hosts delete notes" on public.room_notes
  for delete to authenticated using (author_id = auth.uid() or public.is_room_owner(room_id));
revoke update on public.room_notes from authenticated, anon;
grant update (body) on public.room_notes to authenticated;

create policy "Members read votes" on public.room_note_votes
  for select to authenticated using (public.is_room_member(room_id));
create policy "Members vote" on public.room_note_votes
  for insert to authenticated with check (
    user_id = auth.uid()
    and public.is_room_member(room_id)
    and exists (select 1 from public.room_notes n where n.id = note_id and n.room_id = room_note_votes.room_id)
  );
create policy "Members unvote" on public.room_note_votes
  for delete to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------- joining
-- What an invitee sees before joining: the lecture title and who invited them.
create or replace function public.room_preview(p_code text)
returns table (room_id uuid, title text, host_name text, members integer)
language sql
stable
security definer set search_path = public
as $$
  select r.id, r.title, h.display_name, (select count(*)::integer from public.room_members m where m.room_id = r.id)
  from public.room_invites i
  join public.rooms r on r.id = i.room_id
  left join public.room_members h on h.room_id = r.id and h.user_id = r.owner_id
  where i.code = p_code;
$$;

create or replace function public.join_room(p_code text, p_name text, p_color text default '#2563eb')
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  rid uuid;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  select room_id into rid from public.room_invites where code = p_code;
  if rid is null then
    raise exception 'That invite link is not valid any more. Ask for a new one.';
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

-- ---------------------------------------------------------------- lecture files
insert into storage.buckets (id, name, public, file_size_limit)
values ('room-files', 'room-files', false, 52428800)
on conflict (id) do nothing;

-- Files live at <room id>/<file name>. Anything else in the path fails the checks.
create or replace function public.room_from_path(p_name text)
returns uuid
language sql
immutable
set search_path = public
as $$
  select nullif(substring(p_name from '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/'), '')::uuid;
$$;

create policy "Room members read lecture files" on storage.objects
  for select to authenticated using (bucket_id = 'room-files' and public.is_room_member(public.room_from_path(name)));
create policy "Hosts upload lecture files" on storage.objects
  for insert to authenticated with check (bucket_id = 'room-files' and public.is_room_owner(public.room_from_path(name)));
create policy "Hosts delete lecture files" on storage.objects
  for delete to authenticated using (bucket_id = 'room-files' and public.is_room_owner(public.room_from_path(name)));

-- ---------------------------------------------------------------- realtime
alter publication supabase_realtime add table public.room_notes, public.room_note_votes, public.room_members;
