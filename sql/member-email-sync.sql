begin;

-- Keep the member's login lookup in the same transaction as the Auth update.
create or replace function public.sync_member_auth_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  member_count integer;
  updated_count integer;
begin
  select count(*) into member_count
  from public.users
  where lower(email) = lower(old.email);

  if member_count = 0 then
    return new;
  end if;

  if member_count <> 1 then
    raise exception 'Auth email is linked to multiple member records';
  end if;

  if exists (
    select 1 from public.users where lower(email) = lower(new.email)
  ) then
    raise unique_violation using message = 'Member email is already in use';
  end if;

  update public.users
  set email = lower(new.email)
  where lower(email) = lower(old.email);

  get diagnostics updated_count = row_count;
  if updated_count <> 1 then
    raise exception 'Member email changed concurrently';
  end if;

  return new;
end;
$$;

drop trigger if exists sync_member_auth_email on auth.users;
create trigger sync_member_auth_email
after update of email on auth.users
for each row
when (old.email is not null and new.email is not null
      and lower(old.email) is distinct from lower(new.email))
execute function public.sync_member_auth_email();

-- Fail closed if the migration is missing or the trigger has been disabled.
create or replace function public.member_email_change_status(
  p_current_email text,
  p_next_email text
)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select case
    when not exists (
      select 1
      from pg_catalog.pg_trigger t
      join pg_catalog.pg_class c on c.oid = t.tgrelid
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'auth' and c.relname = 'users'
        and t.tgname = 'sync_member_auth_email'
        and t.tgenabled in ('O', 'A')
    ) then 'not_ready'
    when (
      select count(*) from public.users
      where lower(email) = lower(p_current_email)
    ) <> 1 then 'member_missing'
    when exists (
      select 1 from public.users where lower(email) = lower(p_next_email)
    ) then 'email_in_use'
    else 'ready'
  end;
$$;

revoke all on function public.sync_member_auth_email() from public, anon, authenticated;
revoke all on function public.member_email_change_status(text, text) from public, anon, authenticated;
grant execute on function public.member_email_change_status(text, text) to service_role;

commit;
