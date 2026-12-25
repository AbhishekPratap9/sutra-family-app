-- Additive hardening on top of 0001. Run it straight after 0001.
--
-- 0001 authorises rows by family_id only. These constraints close three gaps a
-- signed-in user could reach by calling the Supabase REST API directly.

-- 1. A row in family A must not point at a member of family B.
alter table public.family_members
  add constraint family_members_id_family_key unique (id, family_id);

alter table public.interactions
  add constraint interactions_member_family_fk
  foreign key (member_id, family_id)
  references public.family_members (id, family_id) on delete cascade;

alter table public.memory_facts
  add constraint memory_facts_member_family_fk
  foreign key (member_id, family_id)
  references public.family_members (id, family_id) on delete cascade;

alter table public.scheduled_nudges
  add constraint scheduled_nudges_member_family_fk
  foreign key (member_id, family_id)
  references public.family_members (id, family_id) on delete cascade;

-- 2. Audio paths must stay inside the row's own family folder, because
--    server jobs delete those objects with the service role.
alter table public.interactions
  add constraint interactions_source_audio_in_family check (
    source_audio_path is null
    or (source_audio_path like family_id::text || '/%' and source_audio_path not like '%..%')
  ),
  add constraint interactions_translated_audio_in_family check (
    translated_audio_path is null
    or (translated_audio_path like family_id::text || '/%' and translated_audio_path not like '%..%')
  );

-- 3. Only the family owner may grant accounts and roles, and only the owner or
--    the person themselves may record consent.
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
         )
       ) then
      raise exception 'not allowed to change privileged member fields' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create trigger family_members_guard_privileged
  before insert or update on public.family_members
  for each row execute function public.guard_member_privileged_columns();
