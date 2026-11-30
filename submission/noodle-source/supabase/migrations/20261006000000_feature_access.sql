-- Which accounts may use features that are not open to everyone yet. Players can read their own rows and
-- nothing else: there is no way to grant yourself a feature from the app.
create table if not exists public.feature_access (
  user_id uuid not null references auth.users on delete cascade,
  feature text not null check (char_length(feature) between 1 and 40),
  primary key (user_id, feature)
);

alter table public.feature_access enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'feature_access' and policyname = 'Read your own feature access') then
    create policy "Read your own feature access" on public.feature_access
      for select to authenticated using (user_id = auth.uid());
  end if;
end;
$$;

revoke all on public.feature_access from anon, authenticated;
grant select on public.feature_access to authenticated;

-- The cheat sheet maker is limited to one account for now: the one whose username is jaffacakeenjoyer.
insert into public.feature_access (user_id, feature)
select id, 'cheatsheet' from public.profiles where display_name = 'jaffacakeenjoyer'
on conflict do nothing;
