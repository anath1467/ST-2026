-- Redeem codes live in a table instead of being written into the function body, so a new code needs no
-- migration and the code is not part of the source. The code that was hard-coded in redeem_code() is
-- carried over from the function's current definition, so nothing has to be typed here.

create table if not exists public.redeem_codes (
  code        text primary key check (code = upper(code) and code !~ '\s'),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Nobody reads or writes this directly. redeem_code() runs as its owner.
alter table public.redeem_codes enable row level security;
revoke all on public.redeem_codes from anon, authenticated;

insert into public.redeem_codes (code)
select upper(m[1])
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace,
lateral regexp_match(p.prosrc, 'code <> ''([^'']+)''') as m
where n.nspname = 'public' and p.proname = 'redeem_code' and m is not null
on conflict do nothing;

create or replace function public.redeem_code(p_code text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  entered text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  prof public.profiles;
  gift text[];
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'Sign in with Google to redeem codes.';
  end if;
  if not exists (select 1 from public.redeem_codes rc where rc.code = entered and rc.active) then
    raise exception 'That code is not valid.';
  end if;

  select * into prof from public.profiles where id = uid for update;
  if not found then
    raise exception 'No profile yet';
  end if;

  insert into public.code_redemptions (user_id, code) values (uid, entered) on conflict do nothing;
  if not found then
    raise exception 'You have already used that code.';
  end if;

  gift := public.grant_random_cosmetics(uid, 5, 5);
  select * into prof from public.profiles where id = uid;
  return jsonb_build_object('profile', to_jsonb(prof), 'granted', to_jsonb(gift));
end;
$$;

revoke all on function public.redeem_code(text) from public, anon;
grant execute on function public.redeem_code(text) to authenticated;
