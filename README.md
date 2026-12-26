# Sutra

A mobile-first web app that helps families stay close across distance, schedules and Indian
languages: translated voice letters, shared memories and follow-ups, audio/video calls, AI
check-ins and gentle call reminders.

Built with Next.js 16, React 19, Tailwind 4, Supabase, Sarvam AI, LiveKit and Upstash.
[BUILD_SPEC.md](BUILD_SPEC.md) is the full specification.

## Requirements

- Node.js 22 (20.9 or newer works) and npm
- A [Supabase](https://supabase.com) project
- A [Sarvam AI](https://dashboard.sarvam.ai) API key, for speech, translation and summaries
- A [LiveKit Cloud](https://cloud.livekit.io) project, for calls
- An [Upstash](https://upstash.com) Redis database (required on Vercel, optional locally)

## Setup

### 1. Install and configure

```bash
npm ci
cp .env.example .env.local
```

Fill in `.env.local`. It is ignored by git; never commit it.

| Variables | Needed for |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | The public address of the app |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Sign-in and all data |
| `SUPABASE_SERVICE_ROLE_KEY` | Webhooks, reminders and the health check |
| `SARVAM_API_KEY` | Voice letters, summaries, captions, check-ins |
| `NEXT_PUBLIC_LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Calls |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Usage limits and audio caching |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Push reminders |
| `CRON_SECRET` (16+ characters) | The reminder job |
| `SARVAM_WEBHOOK_SECRET` (16+ characters) | Voice Agent callbacks |

A feature whose variables are missing reports that it is not configured; the rest keeps working.

Generate the push keys and the two secrets (run the second command once for each secret):

```bash
npx web-push generate-vapid-keys
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

`NEXT_PUBLIC_*` values, the Content Security Policy included, are fixed at build time. Rebuild
after changing one.

### 2. Set up Supabase

1. In the SQL editor, run these in order:
   1. [`supabase/migrations/0001_initial_schema.sql`](supabase/migrations/0001_initial_schema.sql):
      tables, row level security and the private audio bucket
   2. [`supabase/migrations/0002_hardening.sql`](supabase/migrations/0002_hardening.sql):
      extra constraints that stop cross-family references and forged consent
   3. [`supabase/migrations/0003_grants.sql`](supabase/migrations/0003_grants.sql):
      lets signed-in users and the server reach the tables
   4. [`supabase/migrations/0004_contact_details.sql`](supabase/migrations/0004_contact_details.sql):
      email and address for family members

Calls are voice only, recorded and turned into text. Starting a one-to-one call emails the
relative a join link when the `SMTP_*` variables are set; otherwise the app shows the link to
send yourself. They need no account, but the app must be deployed for the link to open on their
device.
2. Under **Authentication → URL Configuration**, set the Site URL and add
   `http://localhost:3000/auth/callback` and `https://<your-domain>/auth/callback` to the
   redirect URLs.
3. Email magic links work by default. For **Continue with Google**, enable the Google provider.

### 3. Run

```bash
npm run dev
```

Open <http://localhost:3000>. `GET /api/health` returns `{"status":"ok","db":"connected"}` once
the database is ready. **Try the demo family** fills your account with three fictional relatives.

## Testing

| Command | What it does |
| --- | --- |
| `npm run typecheck && npm run lint && npm run build` | Static checks and production build |
| `npm test` | Unit tests; runs the migrations in an in-process Postgres |
| `npm run test:e2e` | Smoke test against a production build |
| `npm run test:live` | Calls Sarvam and LiveKit with your real keys (uses credits) |

The smoke test uses Microsoft Edge on Windows. Elsewhere, run
`npx playwright install chromium` once. It talks to a local stand-in for Supabase and blanks the
other service keys, so it does not check your real database, Sarvam, LiveKit or push delivery.
It leaves a test build in `.next`, so run `npm run build` again before `npm start`.

## Deploy to Vercel

1. Import the repository (framework: Next.js, Node.js 22).
2. Add the variables from `.env.example` for Production and Preview. Upstash is required here:
   without it, usage-limited features are refused.
3. Deploy from `main`. [`vercel.json`](vercel.json) sets the region (Mumbai) and time limits.
4. In LiveKit Cloud, add the webhook `https://<your-domain>/api/webhooks/livekit`.
5. In GitHub, add the repository secrets `APP_URL` and `CRON_SECRET` (the same value as on
   Vercel). The reminder job then runs every 15 minutes. GitHub runs scheduled workflows from
   the default branch only.

After deploying, check sign-in, a voice letter on a phone, a call between two devices on
different networks, a push reminder, and that a second account cannot see the first one's family.

## Data and privacy

- Audio is kept in a private bucket and served through links that expire after 120 seconds.
- The reminder job deletes recordings after 30 days; transcripts and summaries stay.
- **Settings → Your data** deletes every family you created. The sign-in account is kept.

## Known limitations

- **Phone check-ins do not place calls.** Consent, number, quiet-hours and daily-limit checks
  run, then the request returns "not connected". The outbound API still has to be confirmed.
- **The Sarvam webhook payload is assumed.** Check it against Sarvam's documentation before use.
- **Voice Agent mode is untested** (`SARVAM_AGENT_*`). The default turn-based check-in is used
  when these are blank.
- **No invitations.** There is no way yet to link a second person's account to a relative, and
  no in-app ringing for incoming calls.
- **Translation of forms of address can be wrong.** `mayura:v1` can misread a message that opens
  by addressing someone ("Amma, …").
- **Upload size.** The app accepts 5 MB, but Vercel caps request bodies at about 4.5 MB. Clip
  length is checked on the server for WAV files only.
- **Live captions are turn-based.** The optional streaming worker is not built.
- **`npm audit` reports `speaker`** (high, no fix), an optional dependency of the Sarvam agent
  SDK that the browser code does not use. `vendor/node-peer-stub` stops the same SDK from
  installing a second copy of Node.js.
