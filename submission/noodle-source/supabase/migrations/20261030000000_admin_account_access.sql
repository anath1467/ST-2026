-- Gives the signed-in account whose username is ADMIN every feature that jaffacakeenjoyer holds (admin panel,
-- cheat sheet maker, showdown answers, all cosmetics, and anything else on the feature_access list). Guest
-- accounts that share either name are not included. Safe to run again.
insert into public.feature_access (user_id, feature)
select target.id, src.feature
from public.profiles target
join auth.users tu on tu.id = target.id and not coalesce(tu.is_anonymous, false)
cross join (
  select distinct a.feature
  from public.feature_access a
  join public.profiles p on p.id = a.user_id
  join auth.users u on u.id = p.id and not coalesce(u.is_anonymous, false)
  where p.display_name = 'jaffacakeenjoyer'
) src
where target.display_name = 'ADMIN'
on conflict do nothing;

-- No AI limit. The server skips the allowance check for accounts on the 'unlimited-ai' list (as it does for 'admin').
insert into public.feature_access (user_id, feature)
select p.id, 'unlimited-ai'
from public.profiles p
join auth.users u on u.id = p.id and not coalesce(u.is_anonymous, false)
where p.display_name = 'ADMIN'
on conflict do nothing;

-- Inserting 'all-cosmetics' fires a trigger that does this already; running it again covers an account that
-- held the feature before this migration.
select public.grant_catalogue_to_owners();
