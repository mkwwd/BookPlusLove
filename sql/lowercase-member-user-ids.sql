-- Existing mixed-case IDs must be entered in lowercase after this migration.
begin;
set local lock_timeout = '5s';
lock table public.users in share row exclusive mode;

do $$
begin
  if exists (
    select 1
    from public.users
    where user_id is not null
    group by lower(user_id)
    having count(*) > 1
  ) then
    raise exception 'Case-insensitive member ID duplicates found; no IDs were changed';
  end if;
end;
$$;

update public.users
set user_id = lower(user_id)
where user_id is distinct from lower(user_id);

create unique index if not exists users_user_id_lower_uidx
  on public.users (lower(user_id));

do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.users'::regclass
      and conname = 'users_user_id_lowercase'
  ) then
    alter table public.users
      add constraint users_user_id_lowercase check (user_id = lower(user_id));
  end if;
end;
$$;

commit;
