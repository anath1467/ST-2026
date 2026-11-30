-- Access to the showdown-answers feature, on the same feature_access list as the cheat sheet maker.
insert into public.feature_access (user_id, feature)
select id, 'showdown-answers' from public.profiles where display_name = 'jaffacakeenjoyer'
on conflict do nothing;

-- Secrets that only accounts on the feature_access list can read. Showdown seals each answer with a public key
-- that ships in the app, and the matching private key sits here, so only an account with access can open them.
-- The key itself is not in this file: it was added by hand under feature 'showdown-answers'.
create table if not exists public.feature_secrets (
  feature text primary key check (char_length(feature) between 1 and 40),
  value text not null
);

alter table public.feature_secrets enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'feature_secrets' and policyname = 'Read secrets for features you have') then
    create policy "Read secrets for features you have" on public.feature_secrets
      for select to authenticated
      using (exists (select 1 from public.feature_access a where a.user_id = (select auth.uid()) and a.feature = feature_secrets.feature));
  end if;
end;
$$;

revoke all on public.feature_secrets from anon, authenticated;
grant select on public.feature_secrets to authenticated;
