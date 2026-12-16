begin;

-- Called only by the admin API. A failure on either side rolls back both deletes.
create or replace function public.delete_member_account(
  p_member_id bigint,
  p_expected_email text,
  p_admin_email text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  login_id uuid;
  deleted_id uuid;
  member_id bigint;
begin
  if lower(p_expected_email) = lower(p_admin_email) or not exists (
    select 1 from public.users
    where lower(email) = lower(p_admin_email) and role = 'ADMIN'
  ) then
    raise insufficient_privilege using message = 'Member deletion not allowed';
  end if;

  -- Lock Auth first, matching the order used by the email sync trigger.
  select id into strict login_id from auth.users
  where lower(email) = lower(p_expected_email) for update;

  select id into strict member_id from public.users
  where lower(email) = lower(p_expected_email) for update;

  if member_id is distinct from p_member_id then
    raise exception 'Member changed during deletion';
  end if;

  delete from public.users where id = member_id;
  if not found then
    raise exception 'Member deletion failed';
  end if;
  delete from auth.users where id = login_id returning id into strict deleted_id;
  return true;
end;
$$;

revoke all on function public.delete_member_account(bigint, text, text) from public, anon, authenticated;
grant execute on function public.delete_member_account(bigint, text, text) to service_role;

commit;
