begin;

create table if not exists public.member_consents (
  user_id bigint not null references public.users(id) on delete cascade,
  version text not null,
  consent_type text not null,
  agreed_at timestamptz not null default now(),
  registered_by text not null check (registered_by in ('self', 'admin')),
  primary key (user_id, version, consent_type)
);

-- Upgrade the existing check without modifying historical decisions.
alter table public.member_consents
  drop constraint if exists member_consents_consent_type_check;
alter table public.member_consents
  add constraint member_consents_consent_type_check
  check (consent_type in ('terms', 'privacy', 'sensitive'));

alter table public.member_consents enable row level security;
revoke all on public.member_consents from public, anon, authenticated;
grant select, insert on public.member_consents to service_role;

-- Replace the old signature to avoid ambiguous PostgREST calls.
drop function if exists public.record_member_consent(text,text,boolean,boolean,jsonb,boolean);

-- The server supplies the verified login email or the newly created Auth email.
create or replace function public.record_member_consent(
  p_email text, p_version text, p_sensitive boolean,
  p_clear boolean default false, p_registration jsonb default null,
  p_by_admin boolean default false, p_terms boolean default false
) returns bigint
language plpgsql security invoker set search_path = ''
as $$
declare
  member public.users%rowtype;
  source text := case when p_by_admin then 'admin' else 'self' end;
begin
  if p_version not in ('1.0', '1.1') and p_terms is not true then
    raise exception 'Membership terms must be accepted';
  end if;
  if p_registration is not null then
    member := jsonb_populate_record(null::public.users, p_registration);
    insert into public.users (email, user_id, name, phone, birthdate, address, baptismal_name, parish_id)
    values (p_email, member.user_id, member.name, member.phone, member.birthdate,
            member.address, member.baptismal_name, member.parish_id)
    returning * into member;
  else
    select * into strict member from public.users where lower(email) = lower(p_email) for update;
    if exists (select from public.member_consents where user_id = member.id
      and version = p_version and consent_type = 'privacy')
      and (not p_terms or exists (select from public.member_consents where user_id = member.id
      and version = p_version and consent_type = 'terms')) then
      return member.id;
    end if;
  end if;

  if not p_sensitive and (nullif(trim(member.baptismal_name), '') is not null or member.parish_id is not null) then
    if p_clear is not true or p_registration is not null then
      raise exception 'Sensitive data needs a decision';
    end if;
    update public.users set baptismal_name = null, parish_id = null where id = member.id;
  end if;

  insert into public.member_consents (user_id, version, consent_type, registered_by)
  values (member.id, p_version, 'privacy', source) on conflict do nothing;
  if p_terms then
    insert into public.member_consents (user_id, version, consent_type, registered_by)
    values (member.id, p_version, 'terms', source) on conflict do nothing;
  end if;
  if p_sensitive then
    insert into public.member_consents (user_id, version, consent_type, registered_by)
    values (member.id, p_version, 'sensitive', source) on conflict do nothing;
  end if;
  return member.id;
end;
$$;

revoke all on function public.record_member_consent(text,text,boolean,boolean,jsonb,boolean,boolean)
  from public, anon, authenticated;
grant execute on function public.record_member_consent(text,text,boolean,boolean,jsonb,boolean,boolean)
  to service_role;
notify pgrst, 'reload schema';
commit;
