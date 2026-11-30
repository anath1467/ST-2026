-- What a student uploads or has made on one device, kept on the account too, so signing in on another device shows it.
-- The browser's own copy (IndexedDB, see src/lib/files.ts) stays the working copy and works offline; this is what the account's other
-- devices read. See src/lib/accountSync.ts.
--
-- One row per record: the file a set was made from, a cheat sheet, the exam papers, a saved lecture room, and the flashcard review
-- history. The record is one document, read and written whole, with any file in the private account-files bucket. The times are the
-- device's own milliseconds, so the newer of two copies can be told apart. Each account sees and changes only its own rows and files.

create table if not exists public.account_records (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('set-file', 'cheatsheet', 'exam-paper', 'saved-room', 'reviews')),
  -- The study set or room the record belongs to. Not a foreign key: a record can arrive before, or outlive, its row.
  key text not null check (char_length(key) between 1 and 100),
  data jsonb not null,
  -- Where the record's file is in the account-files bucket, and a fingerprint of it so an unchanged file is not sent again.
  blob_path text,
  blob_sig text,
  updated_ms bigint not null,
  primary key (user_id, kind, key)
);

alter table public.account_records enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'account_records' and policyname = 'Read your own records') then
    create policy "Read your own records" on public.account_records
      for select to authenticated using (user_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'account_records' and policyname = 'Add your own records') then
    create policy "Add your own records" on public.account_records
      for insert to authenticated with check (user_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'account_records' and policyname = 'Change your own records') then
    create policy "Change your own records" on public.account_records
      for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'account_records' and policyname = 'Delete your own records') then
    create policy "Delete your own records" on public.account_records
      for delete to authenticated using (user_id = (select auth.uid()));
  end if;
end;
$$;

revoke all on public.account_records from anon, authenticated;
grant select, insert, update, delete on public.account_records to authenticated;

-- ---------------------------------------------------------------- files
insert into storage.buckets (id, name, public, file_size_limit)
values ('account-files', 'account-files', false, 52428800)
on conflict (id) do nothing;

-- Files live at <user id>/<kind>/<key>. Anyone may use their own folder and nobody else's.
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'Read your own account files') then
    create policy "Read your own account files" on storage.objects
      for select to authenticated using (bucket_id = 'account-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'Add your own account files') then
    create policy "Add your own account files" on storage.objects
      for insert to authenticated with check (bucket_id = 'account-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'Change your own account files') then
    create policy "Change your own account files" on storage.objects
      for update to authenticated
      using (bucket_id = 'account-files' and (storage.foldername(name))[1] = (select auth.uid())::text)
      with check (bucket_id = 'account-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'Delete your own account files') then
    create policy "Delete your own account files" on storage.objects
      for delete to authenticated using (bucket_id = 'account-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
  end if;
end;
$$;
