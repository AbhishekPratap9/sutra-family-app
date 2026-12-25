// Builds the app for production and starts it against the Supabase stand-in.
// Every variable set here overrides .env.local, so no real service is reached.
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import fixtures from "./fixtures.json" with { type: "json" };
import { startStub } from "./supabase-stub.mjs";

const { appPort, stubPort, cronSecret, webhookSecret } = fixtures;
const appUrl = `http://localhost:${appPort}`;

const env = {
  ...process.env,
  NEXT_TELEMETRY_DISABLED: "1",
  NEXT_PUBLIC_APP_URL: appUrl,
  NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${stubPort}`,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "smoke-publishable-key",
  SUPABASE_SERVICE_ROLE_KEY: "smoke-service-key",
  CRON_SECRET: cronSecret,
  SARVAM_WEBHOOK_SECRET: webhookSecret,
  // Only its presence matters: it makes the reminders button render.
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: "smoke-vapid-public-key",
  ENABLE_PSTN_VOICE_AGENTS: "false",
  SARVAM_API_KEY: "",
  SARVAM_AGENT_ORG_ID: "",
  SARVAM_AGENT_WORKSPACE_ID: "",
  SARVAM_AGENT_APP_ID: "",
  VAPID_PRIVATE_KEY: "",
  VAPID_SUBJECT: "",
  LIVEKIT_URL: "",
  NEXT_PUBLIC_LIVEKIT_URL: "",
  LIVEKIT_API_KEY: "",
  LIVEKIT_API_SECRET: "",
  UPSTASH_REDIS_REST_URL: "",
  UPSTASH_REDIS_REST_TOKEN: "",
  NEXT_PUBLIC_CAPTION_WORKER_URL: "",
  VERCEL: "",
};

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");

const build = spawnSync(process.execPath, [next, "build"], { env, stdio: "inherit" });
if (build.status !== 0) process.exit(build.status ?? 1);

startStub(stubPort);
const server = spawn(process.execPath, [next, "start", "-p", String(appPort)], {
  env,
  stdio: "inherit",
});
server.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.kill(signal));
