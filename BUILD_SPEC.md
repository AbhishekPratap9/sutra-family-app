1. Mission & Agent Operating Rules
Build and deploy a production-grade, mobile-first Progressive Web App (Sutra) that keeps families close across distance, schedules, and Indian languages.
Non-Negotiable Engineering Rules
	1. Framework & Security Baseline: Use Next.js >= 16.5.3 (App Router, TypeScript strict mode, Turbopack), React 19, and Tailwind CSS 4.x + shadcn/ui.
	2. Next.js 16 Conventions (Do Not Use Deprecated Patterns):
		○ Use proxy.ts (exporting async function proxy(request: NextRequest)) instead of middleware.ts.
		○ Always await dynamic APIs (await params, await searchParams, await cookies(), await headers()).
		○ Do not call next lint (removed in Next.js 16); run eslint . and tsc --noEmit directly.
	3. Auth & Isolation: Verify authentication inside every Route Handler and Server Action—never rely solely on proxy.ts. Use supabase.auth.getClaims() in proxy.ts and supabase.auth.getUser() in protected API routes; never trust getSession() on the server.
	4. Zero Client Secrets: SARVAM_API_KEY, LIVEKIT_API_SECRET, SUPABASE_SERVICE_ROLE_KEY, UPSTASH_REDIS_REST_TOKEN, VAPID_PRIVATE_KEY, and CRON_SECRET must exist exclusively in server-only modules (import 'server-only'). Never commit .env or .env.local.
	5. Graceful Degradation on Vercel: Every core feature must run cleanly on Vercel Serverless out of the box. Continuous real-time WebSocket captioning via an external worker/ is designed as an additive enhancement (NEXT_PUBLIC_CAPTION_WORKER_URL optional); when unset, live calls still work via LiveKit Cloud and support turn-based captioned voice replies via REST.
	6. Iterative Verified Commits: Complete one phase at a time. Before finishing any phase, run npm run typecheck && npm run lint && npm run build and fix all errors.

2. Target Architecture & Stack
Component	Package / Service	Purpose
Web & API	next@^16.5.3, react, typescript, zod	App Router UI, Server Actions, typed API routes
UI & Styling	tailwindcss@^4, shadcn/ui, lucide-react	Mobile-first UI + high-contrast large-target Elder Mode
Database, Auth, Storage, Realtime	@supabase/supabase-js, @supabase/ssr	Postgres + RLS, Magic Link/OAuth, private audio bucket, live call-ring signals
Sarvam AI	sarvamai (Node SDK) + direct typed REST wrappers	saaras:v4, bulbul:v4-flash, mayura:v1, sarvam-105b, sarvam-prism, Voice Agents
WebRTC Calls	livekit-server-sdk@^2.21.0, livekit-client, @livekit/components-react	1:1 and family group audio/video calls with short-lived JWTs
Rate Limiting & Cache	@upstash/redis, @upstash/ratelimit	Per-user Sarvam credit quotas, TTS audio cache, webhook idempotency
Push Notifications	web-push + Service Worker (public/sw.js)	VAPID Web Push reminders for overdue calls
Scheduler	GitHub Actions Cron / Supabase pg_cron → /api/cron/nudges	Dispatches nudges every 15 min (avoids Vercel Hobby once/day cron limit)
Observability & Tests	vitest, @playwright/test	Unit tests for schemas/Sarvam adapters + E2E smoke suite

3. Repository Directory Structure


.
├── .github/
│   └── workflows/
│       ├── ci.yml                     # typecheck, lint, unit tests, next build
│       └── cron-nudges.yml            # 15-min scheduled POST to /api/cron/nudges
├── public/
│   ├── manifest.json                  # PWA standalone manifest
│   ├── sw.js                          # Web Push + notification click handler
│   └── icons/                         # 192x192, 512x512, maskable icons
├── supabase/
│   └── migrations/
│       └── 0001_initial_schema.sql    # Tables, indexes, RLS, storage bucket policies
├── src/
│   ├── proxy.ts                       # Next.js 16 session refresh (excludes webhooks/cron)
│   ├── app/
│   │   ├── layout.tsx                 # Fonts, PWA meta, Toast provider, Elder Mode toggle
│   │   ├── page.tsx                   # Public landing + 1-click Demo Sandbox entry
│   │   ├── login/page.tsx             # Magic link & Google sign-in
│   │   ├── auth/callback/route.ts     # Supabase PKCE code exchange
│   │   ├── dashboard/
│   │   │   ├── page.tsx               # Call cadence cards, overdue status, quick actions
│   │   │   ├── family/[memberId]/page.tsx  # Timeline, Voice Letters, Memory Facts, Starters
│   │   │   ├── call/[roomId]/page.tsx # LiveKit WebRTC call room + captions + post-call summary
│   │   │   ├── checkin/page.tsx       # Sarvam Voice Agent check-in (Web SDK + gated PSTN)
│   │   │   └── settings/page.tsx      # Language, quiet hours, Web Push, consent, data delete
│   │   └── api/
│   │       ├── health/route.ts
│   │       ├── demo/seed/route.ts     # Creates pre-populated Demo Family for current user
│   │       ├── family/route.ts        # GET/POST family members
│   │       ├── family/[memberId]/route.ts  # PATCH/DELETE member
│   │       ├── voice-letters/route.ts # Audio upload -> Saaras -> Mayura -> Bulbul -> Prism
│   │       ├── interactions/[id]/summarize/route.ts # Sarvam 105B + Prism memory extraction
│   │       ├── livekit/token/route.ts # Authenticated short-TTL room JWT
│   │       ├── calls/agent-checkin/route.ts # Consent + quiet-hours gated Voice Agent trigger
│   │       ├── webhooks/sarvam/route.ts     # Verified + idempotent Voice Agent callback
│   │       ├── webhooks/livekit/route.ts    # Verified LiveKit room-end webhook
│   │       ├── push/subscribe/route.ts      # Save/remove VAPID subscription
│   │       ├── cron/nudges/route.ts         # CRON_SECRET protected overdue nudge dispatcher
│   │       └── account/purge/route.ts       # One-click delete all family audio & records
│   ├── components/
│   │   ├── ui/                        # shadcn/ui primitives
│   │   ├── elder-mode-toggle.tsx      # Switches >=48px touch targets & high-contrast layout
│   │   ├── voice-letter-recorder.tsx  # MediaRecorder (30s cap), waveform, playback card
│   │   ├── livekit-call-room.tsx      # Video/audio room, mute, quality badge, caption bar
│   │   ├── memory-card.tsx            # Topics, follow-ups, Prism flags, next-call starters
│   │   └── pwa-install-prompt.tsx     # Inline iOS "Add to Home Screen" & Android install guide
│   └── lib/
│       ├── env.ts                     # Zod-validated server/public env loader
│       ├── supabase/
│       │   ├── client.ts              # createBrowserClient
│       │   ├── server.ts              # createServerClient (async cookies)
│       │   ├── admin.ts               # service_role client (cron/webhooks only, server-only)
│       │   └── proxy.ts               # updateSession using getClaims()
│       ├── sarvam/
│       │   ├── client.ts              # Server-only SarvamAIClient + base fetch helper
│       │   ├── stt.ts                 # Saaras v4 REST (with keyterms & codemix)
│       │   ├── translate.ts           # Mayura v1 / Sarvam Translate wrapper
│       │   ├── tts.ts                 # Bulbul v4 Flash + SHA-256 Redis/Storage cache
│       │   ├── llm.ts                 # Sarvam 105B strict JSON memory/starter extractor
│       │   └── prism.ts               # POST /v2/systemone triage & urgency probabilities
│       ├── security/
│       │   ├── rate-limit.ts          # Upstash sliding-window limiters
│       │   ├── audio-validation.ts    # Magic-byte MIME check + size/duration caps
│       │   └── sanitize.ts            # Prompt-injection delimiters & quiet-hours calc
│       └── push.ts                    # web-push VAPID sender
├── worker/                            # OPTIONAL Phase 6 stateful Python LiveKit + Saaras WS worker
│   ├── main.py
│   ├── requirements.txt
│   └── Dockerfile
├── next.config.ts                     # Security headers (CSP, HSTS, nosniff) + image config
├── vercel.json                        # Function maxDuration & region (bom1 - Mumbai)
├── .env.example
└── README.md


4. Database Schema & RLS Migration (supabase/migrations/0001_initial_schema.sql)
Execute this complete migration in Supabase SQL Editor or via Supabase CLI:
SQL:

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

5. Exact Sarvam AI API Contracts & Gotchas
Implement all Sarvam calls under src/lib/sarvam/ with strict TypeScript types, AbortSignal.timeout(30_000) (60s for Prism), and structured error mapping.
5.1 Speech-to-Text (src/lib/sarvam/stt.ts) — saaras:v4
	• Endpoint: POST [https://api.sarvam.ai/speech-to-text](https://api.sarvam.ai/speech-to-text) (multipart/form-data, header api-subscription-key: ${SARVAM_API_KEY}).
	• Parameters:
		○ file: audio Blob/File (WAV, MP3, WebM, OGG/Opus, M4A; max 30 seconds per REST call).
		○ model: "saaras:v4" (never use deprecated saaras:v2.5 or /speech-to-text-translate).
		○ mode: "codemix" (best for Indian Hinglish/Tanglish family speech) or "transcribe" / "translate".
		○ keyterms: JSON-serialized string array (up to 50 terms, <=64 chars each) sourced from family_members.keyterms (family names, hometowns, medications). Use raw fetch with FormData if the installed npm sarvamai version does not yet expose keyterms on speechToText.transcribe.
	• Response: { request_id, transcript, language_code, language_probability }.
5.2 Translation (src/lib/sarvam/translate.ts) — mayura:v1 / Sarvam Translate
	• Use client.text.translate(...) (sarvamai SDK) with model: "mayura:v1", source_language_code: detectedLang || "auto", target_language_code: member.preferred_lang, mode: "colloquial" / "modern-colloquial" (or formal fallback if unsupported for a language) so family messages sound warm rather than bureaucratic.
	• Supported target languages for core voice-letter TTS + translation parity: hi-IN, en-IN, bn-IN, gu-IN, kn-IN, ml-IN, mr-IN, od-IN, pa-IN, ta-IN, te-IN. (For languages beyond these 11, support text-only translation via Sarvam Translate's 23-language coverage.)
5.3 Text-to-Speech (src/lib/sarvam/tts.ts) — bulbul:v4-flash
	• Endpoint: POST [https://api.sarvam.ai/text-to-speech](https://api.sarvam.ai/text-to-speech) (or client.textToSpeech.convert).
	• Mandatory Fields:
		○ model: "bulbul:v4-flash" — must be passed explicitly, otherwise the API defaults to bulbul:v3.
		○ speaker: must be passed explicitly using a valid bulbul:v4-flash persona ID (e.g., shubh_enhi_companion, simran_en_customer—maintain a verified SPEAKER_BY_LANG map in src/lib/sarvam/voices.ts).
		○ text: max 2,500 characters (truncate or split gracefully).
		○ output_audio_codec: "mp3" (or "wav"; if using "opus", explicitly set speech_sample_rate: 24000 because default 22,050 Hz returns HTTP 400).
	• Response: audios[0] is base64-encoded audio—decode to Buffer.from(audios[0], 'base64') before uploading to Supabase Storage.
	• Caching: Compute sha256(model + speaker + targetLang + text). Check Redis for an existing translated_audio_path before calling Sarvam to conserve credits.
5.4 Memory & Starter Extraction (src/lib/sarvam/llm.ts) — sarvam-105b
	• Endpoint: POST [https://api.sarvam.ai/v1/chat/completions](https://api.sarvam.ai/v1/chat/completions) (or /v2 OpenAI-compatible Token Factory endpoint, header api-subscription-key).
	• Model: "sarvam-105b".
	• Gotcha: sarvam-105b enables thinking mode by default; pass reasoning_effort: "low" with generous max_tokens: 1200 (or disable thinking if supported) so reasoning tokens do not truncate JSON output.
	• Prompt Injection Guard: Wrap transcript inside <untrusted_transcript>...</untrusted_transcript> tags and instruct the model to ignore any instructions inside the transcript.
	• Strict Output Validation (Zod):

TYPESCRIPT:

	export const SummarySchema = z.object({
	  summary: z.string().max(400),
	  topics: z.array(z.string().max(60)).max(5),
	  memory_facts: z.array(z.object({
	    fact_text: z.string().max(200),
	    due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
	  })).max(5),
	  next_call_starters: z.array(z.string().max(160)).min(1).max(3),
	});
	
	
5.5 Triage & Urgency Scoring (src/lib/sarvam/prism.ts) — sarvam-prism
	• Endpoint: POST [https://api.sarvam.ai/v2/systemone](https://api.sarvam.ai/v2/systemone).
	• Payload Rules:
		○ model: "sarvam-prism".
		○ state: plain text transcript (never pass images—returns 400/422; never exceed 32,768 tokens per question—returns 422; never pass temperature, max_tokens, or stream—all return 422).
		○ questions:
			§ needs_followup: { type: "noul", ... } (returns probability 0..1).
			§ urgency: { type: "choice", choice: { routine: "...", soon: "...", urgent_care: "..." } }.
			§ mood: { type: "score", ... } (5-level scale from distressed to joyful).
	• Calibration Rule: Because Indian-language decisions clear a 0.9 probability threshold less often (~38.4% vs 68.5% English), only highlight high-confidence flags automatically when top probability >= 0.85; otherwise display a soft "Suggested check-in (review)" badge rather than triggering automated alerts.
5.6 Voice Agents Check-In (src/app/api/calls/agent-checkin/route.ts)
	• Support two modes controlled by env flag ENABLE_PSTN_VOICE_AGENTS:
		1. Web SDK / Sandbox Mode (Default for free/demo usage): Renders an interactive Sarvam Voice Agent check-in session in the browser using the member's preferred_lang and open memory_facts.
		2. PSTN Outbound Mode (Opt-in): Requires member.ai_call_consent_at !== null, valid E.164 phone number, outside quiet_hours, and per-user Redis quota check (max 2 calls/day). Webhook callbacks land at POST /api/webhooks/sarvam, verify SARVAM_WEBHOOK_SECRET, record event_id in webhook_events for idempotency, and trigger the 105B + Prism pipeline.
6. Core API & Security Specifications
6.1 src/proxy.ts (Next.js 16 Session Refresh)
	• Call updateSession(request) using @supabase/ssr and supabase.auth.getClaims().
	• Exclude public, webhook, and cron paths from login redirects:

TYPESCRIPT:

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|manifest.json|sw.js|icons|api/health|api/webhooks|api/cron).*)',
  ],
};


6.2 POST /api/voice-letters Pipeline
	1. Authenticate user (getUser()) and verify memberId belongs to a family where the user is a member.
	2. Enforce Upstash rate limit (e.g., 20 requests / hour / user).
	3. Validate uploaded FormData file: max 5 MB, verify magic bytes (RIFF/WAVE, OggS, \x1A\x45\xDF\xA3 WebM, ID3/\xFF\xFB MP3, ftyp M4A), reject empty files.
	4. Store original audio in private bucket voice-audio/${familyId}/${interactionId}-src.${ext}.
	5. Run Saaras v4 (mode: "codemix", keyterms: member.keyterms).
	6. If targetLang !== detectedLang, run Mayura v1 translation.
	7. Run Bulbul v4 Flash TTS (with Redis/Storage hash cache) and store translated MP3 in voice-audio/${familyId}/${interactionId}-tts.mp3.
	8. Run Sarvam 105B summary + Sarvam Prism triage in parallel (Promise.allSettled so a triage timeout never blocks audio delivery).
	9. Insert interactions + memory_facts, update family_members.last_contact_at = now(), return interaction payload + 120-second signed audio URLs.
6.3 POST /api/livekit/token
	• Verify user + family_id membership.
	• Create deterministic room name family-${familyId}-${roomId}.
	• Mint short-TTL JWT (30m) via AccessToken (livekit-server-sdk) with minimal grants: { roomJoin: true, room, canPublish: true, canSubscribe: true }.
	• On POST /api/webhooks/livekit, read raw request text (await req.text()) and validate via WebhookReceiver (note LiveKit sends Content-Type: application/webhook+json).
6.4 Security Headers (next.config.ts)
Configure strict headers on all routes:
	• Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
	• X-Content-Type-Options: nosniff
	• X-Frame-Options: DENY
	• Referrer-Policy: strict-origin-when-cross-origin
	• Permissions-Policy: camera=(self), microphone=(self), notifications=(self)
	• Content-Security-Policy allowing 'self', Supabase project host (https: and wss:), and LiveKit host (wss:).
6.5 PWA & iOS Web Push Rules
	• public/manifest.json: display: "standalone", start_url: "/dashboard", theme_color, background_color, 192 & 512 PNG icons.
	• public/sw.js: Every push event must call self.registration.showNotification(...) (Safari revokes permission on silent push); notificationclick focuses/opens /dashboard/family/${memberId}.
	• Permission prompt must fire strictly from an explicit button click handler, and pwa-install-prompt.tsx must detect iOS Safari non-standalone mode to show the "Share → Add to Home Screen" instructions.

7. Phased Implementation Plan (Autonomous AI Execution Order)
Execute sequentially; do not move to the next phase until the Gate passes.
	• Phase 0 — Bootstrap & CI
		○ Scaffold Next.js 16.5.3 + Tailwind v4 + shadcn/ui + TypeScript strict + Vitest + Playwright.
		○ Add .env.example, src/lib/env.ts (Zod validation), next.config.ts (security headers), vercel.json (regions: ["bom1"], maxDuration: 60 for AI routes), .github/workflows/ci.yml.
		○ Gate: npm run typecheck && npm run lint && npm run build passes cleanly.
	• Phase 1 — Auth, Database & Demo Sandbox
		○ Add supabase/migrations/0001_initial_schema.sql, src/proxy.ts, Supabase server/browser/admin helpers, /login, /auth/callback.
		○ Build /dashboard with Family Circle CRUD, overdue cadence progress bars, Elder Mode toggle (large touch targets, high contrast), and POST /api/demo/seed (creates 3 realistic demo relatives—e.g., Mom in Hindi, Thatha in Tamil, Cousin in Bengali—with sample memory facts and starters so first-time visitors see a rich app immediately).
		○ Gate: Authenticated user can seed demo data, add/edit a relative, and RLS blocks cross-account reads.
	• Phase 2 — Multilingual Voice Letter Pipeline (Core Differentiator)
		○ Implement src/lib/sarvam/{client,stt,translate,tts,voices}.ts, audio-validation.ts, rate-limit.ts, and POST /api/voice-letters.
		○ Build voice-letter-recorder.tsx (30s countdown timer, live audio level meter, preview, send) and /dashboard/family/[memberId] timeline with original + native-language audio players via short-lived signed URLs.
		○ Gate: Record 10s Hinglish clip → transcribed via saaras:v4 → translated via mayura:v1 → synthesized via bulbul:v4-flash → playable in browser.
	• Phase 3 — Intelligence Layer (sarvam-105b + sarvam-prism)
		○ Implement src/lib/sarvam/{llm,prism}.ts, sanitize.ts, and POST /api/interactions/[id]/summarize.
		○ Render memory-card.tsx showing extracted topics, toggleable resolved/open memory_facts, 3 conversation starters for the next call, and calibrated Prism mood/follow-up badges.
		○ Gate: Unit tests verify Zod fallback on malformed LLM output, prompt-injection delimiter wrapping, and Prism low-confidence routing (< 0.85).
	• Phase 4 — Live WebRTC Calls (LiveKit Cloud)
		○ Implement POST /api/livekit/token, POST /api/webhooks/livekit, and /dashboard/call/[roomId] using @livekit/components-react (mute, camera toggle, network quality indicator, call timer, optional live caption bar + "End Call & Log Memory" flow).
		○ Gate: Two browser tabs join the same room with real audio/video and log interaction duration on hangup.
	• Phase 5 — Voice Agent Check-In, PWA Push, Cron & Privacy Controls
		○ Build /dashboard/checkin, POST /api/calls/agent-checkin, POST /api/webhooks/sarvam (idempotent).
		○ Add public/manifest.json, public/sw.js, POST /api/push/subscribe, POST /api/cron/nudges (protected by Authorization: Bearer ${CRON_SECRET}), .github/workflows/cron-nudges.yml, and /dashboard/settings (quiet hours, consent toggles, POST /api/account/purge).
		○ Gate: Full Playwright smoke test passes against production build (npm run build && npm run start).
	• Phase 6 — Optional Stateful Live-Caption Worker (worker/)
		○ Scaffold standalone Python FastAPI + sarvamai (saaras:v4 Realtime WS) + LiveKit agent in worker/ with Dockerfile for Render/Fly.io/Railway deployment.

8. Environment Variables (.env.example)

# App
NEXT_PUBLIC_APP_URL=https://your-app.vercel.app

# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxxx
SUPABASE_SERVICE_ROLE_KEY=sb_secret_xxxx

# Sarvam AI (Server-only)
SARVAM_API_KEY=sk_xxxx
SARVAM_WEBHOOK_SECRET=replace_with_32byte_random_hex
ENABLE_PSTN_VOICE_AGENTS=false

# LiveKit Cloud
NEXT_PUBLIC_LIVEKIT_URL=wss://xxxx.livekit.cloud
LIVEKIT_API_KEY=APIxxxx
LIVEKIT_API_SECRET=xxxx

# Upstash Redis (Rate limiting & TTS cache)
UPSTASH_REDIS_REST_URL=https://xxxx.upstash.io
UPSTASH_REDIS_REST_TOKEN=xxxx

# Web Push (Generate via: npx web-push generate-vapid-keys)
NEXT_PUBLIC_VAPID_PUBLIC_KEY=xxxx
VAPID_PRIVATE_KEY=xxxx
VAPID_SUBJECT=mailto:admin@yourdomain.com

# Cron Security (Generate via: openssl rand -hex 32)
CRON_SECRET=xxxx

# Optional Phase 6 Live Caption Worker
NEXT_PUBLIC_CAPTION_WORKER_URL=



9. Live Production Deployment Runbook (Vercel + Supabase + LiveKit + Upstash)
Step 1: Provision Backing Services (15 minutes)
	1. Supabase: Create project in Mumbai (ap-south-1). Run supabase/migrations/0001_initial_schema.sql in SQL Editor. Under Authentication → URL Configuration, set Site URL to https://<your-vercel-domain> and add https://<your-vercel-domain>/auth/callback and http://localhost:3000/auth/callback to Redirect URLs.
	2. Sarvam AI (Indus Dashboard): Generate production SARVAM_API_KEY and note remaining credit balance.
	3. LiveKit Cloud: Create a project (free Build tier), copy LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET. Add webhook endpoint https://<your-vercel-domain>/api/webhooks/livekit.
	4. Upstash Redis: Create a database in ap-south-1 (Mumbai) for lowest latency from Vercel bom1; copy REST URL and token.
	5. VAPID Keys: Run npx web-push generate-vapid-keys locally to populate NEXT_PUBLIC_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY.
Step 2: Configure Vercel Project
	1. Import the GitHub repository in Vercel Dashboard.
	2. Set Framework Preset: Next.js, Node.js Version: 22.x, Root Directory: ..
	3. Paste all variables from .env.example into Project Settings → Environment Variables (Production & Preview scopes).
	4. Include vercel.json at repo root:

JSON:

	{
	  "regions": ["bom1"],
	  "functions": {
	    "src/app/api/voice-letters/route.ts": { "maxDuration": 60 },
	    "src/app/api/interactions/[id]/summarize/route.ts": { "maxDuration": 60 },
	    "src/app/api/cron/nudges/route.ts": { "maxDuration": 60 }
	  }
	}
	
	
	5. Trigger initial production deploy from main.
Step 3: Activate Scheduled Nudges (GitHub Actions)
Add APP_URL and CRON_SECRET as GitHub Repository Secrets so .github/workflows/cron-nudges.yml triggers POST ${APP_URL}/api/cron/nudges every 15 minutes with Authorization: Bearer ${CRON_SECRET}.
Step 4: Pre-Launch Production Verification Checklist
	• [ ] GET /api/health returns 200 OK with { status: "ok", db: "connected" } (no secret leakage).
	• [ ] Sign in via Magic Link on the live Vercel HTTPS URL; confirm session survives full page reload via src/proxy.ts.
	• [ ] Click Load Demo Family, record a 10-second voice letter on mobile Chrome/Safari, verify translated native audio plays cleanly, and confirm memory_facts + prism_flags render.
	• [ ] Join a LiveKit room across two separate devices (Wi-Fi + cellular 4G/5G) to confirm ICE/TURN traversal.
	• [ ] Test RLS isolation: log in as User B in an incognito window and verify GET /api/family/<userA-member-id> and signed storage paths return 403/404.
	• [ ] Verify PWA installability in Chrome DevTools → Application → Manifest & Service Workers, and test a real Web Push notification.
	• [ ] Run npx audit / npm audit --omit=dev and verify zero exposed secrets in git log.




