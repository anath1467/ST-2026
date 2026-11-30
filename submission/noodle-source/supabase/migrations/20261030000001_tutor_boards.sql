-- The personal tutor's whiteboards, kept on the account as well as on the device, so a board saved on one device can be opened on
-- another. The browser's own copy stays as the working copy and works offline; this is what the other devices read.
--
-- One row per board. The marks, the pinned question's picture, the hints and the marks to ignore are one document, since a board is
-- always read and written whole. The times are the device's own milliseconds, so that a board read back is exactly the record that
-- was saved and the newer of two copies can be told apart. Each account sees and changes only its own boards.

create table if not exists public.tutor_boards (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  -- The set it was opened from, for going back to it. Not a foreign key: a set can live only on a device.
  set_id text not null default '' check (char_length(set_id) <= 100),
  title text not null check (char_length(title) between 1 and 200),
  template text not null check (template in ('blank', 'dots', 'lines', 'grid')),
  subject text not null check (char_length(subject) between 1 and 40),
  data jsonb not null,
  created_ms bigint not null,
  updated_ms bigint not null
);

create index if not exists tutor_boards_user_idx on public.tutor_boards (user_id, updated_ms desc);

alter table public.tutor_boards enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'tutor_boards' and policyname = 'Read your own boards') then
    create policy "Read your own boards" on public.tutor_boards
      for select to authenticated using (user_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'tutor_boards' and policyname = 'Add your own boards') then
    create policy "Add your own boards" on public.tutor_boards
      for insert to authenticated with check (user_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'tutor_boards' and policyname = 'Change your own boards') then
    create policy "Change your own boards" on public.tutor_boards
      for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'tutor_boards' and policyname = 'Delete your own boards') then
    create policy "Delete your own boards" on public.tutor_boards
      for delete to authenticated using (user_id = (select auth.uid()));
  end if;
end;
$$;

revoke all on public.tutor_boards from anon, authenticated;
grant select, insert, update, delete on public.tutor_boards to authenticated;
