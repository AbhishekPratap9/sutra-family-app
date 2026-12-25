create extension if not exists pgcrypto;

-- 1. Families
create table public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  created_by uuid references auth.users(id) on delete cascade not null,
  created_at timestamptz not null default now()
);

-- 2. Family Members
create table public.family_members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references public.families(id) on delete cascade not null,
  user_id uuid references auth.users(id) on delete set null,
  display_name text not null check (char_length(display_name) between 1 and 80),
  relation_label text not null check (char_length(relation_label) between 1 and 40),
  preferred_lang text not null default 'hi-IN',
  timezone text not null default 'Asia/Kolkata',
  phone_e164 text,
  quiet_hours_start time not null default '22:00',
  quiet_hours_end time not null default '07:30',
  cadence_days int not null default 3 check (cadence_days between 1 and 90),
  keyterms text[] not null default '{}',
  ai_call_consent_at timestamptz,
  voice_clone_consent_at timestamptz,
  sarvam_voice_speaker text not null default 'shubh_enhi_companion',
  role text not null default 'member' check (role in ('admin', 'member', 'elder')),
  last_contact_at timestamptz,
  created_at timestamptz not null default now()
);

create index idx_family_members_family on public.family_members(family_id);
create index idx_family_members_user on public.family_members(user_id);

-- 3. Interactions (voice letters, WebRTC calls, AI check-ins, manual logs)
create table public.interactions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references public.families(id) on delete cascade not null,
  member_id uuid references public.family_members(id) on delete cascade not null,
  created_by uuid references auth.users(id) on delete set null,
  channel text not null check (channel in ('webrtc', 'voice_letter', 'ai_call', 'manual_log')),
  direction text not null check (direction in ('inbound', 'outbound')),
  duration_sec int not null default 0 check (duration_sec >= 0),
  source_audio_path text,
  translated_audio_path text,
  source_lang text,
  target_lang text,
  transcript_raw text,
  transcript_translated text,
  summary_json jsonb,
  prism_flags jsonb,
  retention_expires_at timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz not null default now()
);

create index idx_interactions_member_created on public.interactions(member_id, created_at desc);

-- 4. Extracted Memory Facts & Follow-ups
create table public.memory_facts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references public.families(id) on delete cascade not null,
  member_id uuid references public.family_members(id) on delete cascade not null,
  fact_text text not null check (char_length(fact_text) between 1 and 500),
  due_date date,
  source_interaction_id uuid references public.interactions(id) on delete set null,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);

create index idx_memory_facts_member on public.memory_facts(member_id, resolved);

-- 5. Web Push Subscriptions
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  endpoint text unique not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

-- 6. Scheduled Nudges
create table public.scheduled_nudges (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references public.families(id) on delete cascade not null,
  member_id uuid references public.family_members(id) on delete cascade not null,
  run_at timestamptz not null,
  nudge_type text not null check (nudge_type in ('push_reminder', 'ai_checkin_call')),
  status text not null default 'pending' check (status in ('pending', 'sent', 'cancelled', 'failed')),
  created_at timestamptz not null default now()
);

create index idx_scheduled_nudges_due on public.scheduled_nudges(status, run_at);

-- 7. Webhook Idempotency Log
create table public.webhook_events (
  event_id text primary key,
  provider text not null,
  received_at timestamptz not null default now()
);

-- Helper function to check family membership without recursive RLS loops
create or replace function public.is_family_member(target_family_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.family_members fm
    where fm.family_id = target_family_id
      and fm.user_id = auth.uid()
  ) or exists (
    select 1
    from public.families f
    where f.id = target_family_id
      and f.created_by = auth.uid()
  );
$$;

-- Enable RLS everywhere
alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.interactions enable row level security;
alter table public.memory_facts enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.scheduled_nudges enable row level security;
alter table public.webhook_events enable row level security;

-- Policies
create policy "families_select" on public.families
  for select using (public.is_family_member(id));
create policy "families_insert" on public.families
  for insert with check (created_by = auth.uid());
create policy "families_update" on public.families
  for update using (created_by = auth.uid());
create policy "families_delete" on public.families
  for delete using (created_by = auth.uid());

create policy "members_all" on public.family_members
  for all using (public.is_family_member(family_id))
  with check (public.is_family_member(family_id));

create policy "interactions_all" on public.interactions
  for all using (public.is_family_member(family_id))
  with check (public.is_family_member(family_id));

create policy "memory_facts_all" on public.memory_facts
  for all using (public.is_family_member(family_id))
  with check (public.is_family_member(family_id));

create policy "push_own" on public.push_subscriptions
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "nudges_all" on public.scheduled_nudges
  for all using (public.is_family_member(family_id))
  with check (public.is_family_member(family_id));

-- Private storage bucket for voice notes (never public!)
insert into storage.buckets (id, name, public)
values ('voice-audio', 'voice-audio', false)
on conflict (id) do nothing;

create policy "voice_audio_family_read" on storage.objects
  for select using (
    bucket_id = 'voice-audio'
    and public.is_family_member((storage.foldername(name))[1]::uuid)
  );

create policy "voice_audio_family_write" on storage.objects
  for insert with check (
    bucket_id = 'voice-audio'
    and public.is_family_member((storage.foldername(name))[1]::uuid)
  );

create policy "voice_audio_family_delete" on storage.objects
  for delete using (
    bucket_id = 'voice-audio'
    and public.is_family_member((storage.foldername(name))[1]::uuid)
  );
