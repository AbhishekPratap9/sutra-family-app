import "server-only";
import { z } from "zod";

export { publicEnv, getSupabasePublicEnv, isSupabaseConfigured } from "./env.public";

/**
 * Server secrets. Validation is lazy so `next build` succeeds without them, and
 * each feature asks only for the variables it needs.
 */
const blankToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const optional = z.preprocess(blankToUndefined, z.string().optional());

const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: optional,
  SARVAM_API_KEY: optional,
  SARVAM_WEBHOOK_SECRET: z.preprocess(blankToUndefined, z.string().min(16).optional()),
  SARVAM_AGENT_ORG_ID: optional,
  SARVAM_AGENT_WORKSPACE_ID: optional,
  SARVAM_AGENT_APP_ID: optional,
  ENABLE_PSTN_VOICE_AGENTS: z.preprocess(blankToUndefined, z.enum(["true", "false"]).default("false")),
  LIVEKIT_URL: optional,
  LIVEKIT_API_KEY: optional,
  LIVEKIT_API_SECRET: optional,
  UPSTASH_REDIS_REST_URL: optional,
  UPSTASH_REDIS_REST_TOKEN: optional,
  VAPID_PRIVATE_KEY: optional,
  VAPID_SUBJECT: optional,
  CRON_SECRET: z.preprocess(blankToUndefined, z.string().min(16).optional()),
  SMTP_HOST: optional,
  SMTP_PORT: optional,
  SMTP_USER: optional,
  SMTP_PASS: optional,
  EMAIL_FROM: optional,
});

export type ServerEnv = z.infer<typeof serverSchema>;

export class ConfigError extends Error {
  constructor(readonly missing: string[]) {
    super(`Missing server configuration: ${missing.join(", ")}`);
    this.name = "ConfigError";
  }
}

export function getServerEnv(): ServerEnv {
  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) {
    // Report variable names only, never values.
    throw new ConfigError(parsed.error.issues.map((issue) => issue.path.join(".")));
  }
  return parsed.data;
}

type StringKey = Exclude<keyof ServerEnv, "ENABLE_PSTN_VOICE_AGENTS">;

export function requireServerEnv<K extends StringKey>(...keys: K[]): Record<K, string> {
  const env = getServerEnv();
  const missing = keys.filter((key) => !env[key]);
  if (missing.length > 0) throw new ConfigError(missing);
  return Object.fromEntries(keys.map((key) => [key, env[key] as string])) as Record<K, string>;
}
