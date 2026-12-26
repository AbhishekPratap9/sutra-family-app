-- Email and postal address for family members. Both are optional.

alter table public.family_members
  add column email text
    constraint family_members_email_check check (char_length(email) between 3 and 254),
  add column address text
    constraint family_members_address_check check (char_length(address) between 1 and 500);

-- Contact details are as sensitive as the phone number: only the family owner
-- or the person themselves may change them. Same function as 0002, extended.
create or replace function public.guard_member_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_owner boolean;
begin
  -- No end user: service role or a cascading auth.users delete.
  if auth.uid() is null then
    return new;
  end if;

  select exists (
    select 1 from public.families f
    where f.id = new.family_id and f.created_by = auth.uid()
  ) into is_owner;

  if is_owner then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.user_id is not null
       or new.role = 'admin'
       or new.ai_call_consent_at is not null
       or new.voice_clone_consent_at is not null then
      raise exception 'not allowed to set privileged member fields' using errcode = '42501';
    end if;
  else
    if new.family_id is distinct from old.family_id
       or new.user_id is distinct from old.user_id
       or new.role is distinct from old.role
       or (
         old.user_id is distinct from auth.uid()
         and (
           new.ai_call_consent_at is distinct from old.ai_call_consent_at
           or new.voice_clone_consent_at is distinct from old.voice_clone_consent_at
           or new.phone_e164 is distinct from old.phone_e164
           or new.email is distinct from old.email
           or new.address is distinct from old.address
         )
       ) then
      raise exception 'not allowed to change privileged member fields' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;
