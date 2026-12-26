import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { ConfigError } from "@/lib/env";
import { HttpError } from "@/lib/http";
import { getRedis } from "@/lib/redis";

/** Per-user quotas that protect Sarvam credits. */
export const LIMITS = {
  voiceLetter: { requests: 20, windowSeconds: 3600 },
  summarize: { requests: 30, windowSeconds: 3600 },
  caption: { requests: 60, windowSeconds: 3600 },
  checkinTurn: { requests: 40, windowSeconds: 3600 },
  agentCall: { requests: 2, windowSeconds: 86_400 },
  agentSession: { requests: 10, windowSeconds: 86_400 },
  livekitToken: { requests: 60, windowSeconds: 3600 },
  callInvite: { requests: 10, windowSeconds: 3600 },
  // About 45 minutes of two-sided talk.
  callSegment: { requests: 240, windowSeconds: 3600 },
} as const;

export type LimitName = keyof typeof LIMITS;

const limiters = new Map<LimitName, Ratelimit>();
const memory = new Map<string, number[]>();

export function resetMemoryLimits(): void {
  memory.clear();
}

/** Sliding window held in this process. For local development and tests only. */
function memoryLimit(name: LimitName, userId: string): { success: boolean; reset: number } {
  const { requests, windowSeconds } = LIMITS[name];
  const now = Date.now();
  const key = `${name}:${userId}`;
  const hits = (memory.get(key) ?? []).filter((hit) => now - hit < windowSeconds * 1000);
  const success = hits.length < requests;
  if (success) hits.push(now);
  memory.set(key, hits);
  return { success, reset: (hits[0] ?? now) + windowSeconds * 1000 };
}

async function upstashLimit(name: LimitName, userId: string) {
  const redis = getRedis();
  if (!redis) {
    // A per-instance counter is no protection on serverless: refuse instead.
    if (process.env.VERCEL) {
      throw new ConfigError(["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"]);
    }
    return memoryLimit(name, userId);
  }

  let limiter = limiters.get(name);
  if (!limiter) {
    const { requests, windowSeconds } = LIMITS[name];
    limiter = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(requests, `${windowSeconds} s`),
      prefix: `sutra:rl:${name}`,
      analytics: false,
      timeout: 4000,
    });
    limiters.set(name, limiter);
  }

  const unavailable = new HttpError(503, "Please try again in a moment.");
  try {
    const result = await limiter.limit(userId);
    // By default the library lets requests through when Redis is slow.
    if (result.reason === "timeout") throw unavailable;
    return result;
  } catch (error) {
    if (error === unavailable) throw error;
    console.error("Rate limiter failed:", error instanceof Error ? error.message : error);
    throw unavailable;
  }
}

export async function enforceRateLimit(name: LimitName, userId: string): Promise<void> {
  const { success, reset } = await upstashLimit(name, userId);
  if (success) return;
  const retryAfter = Math.max(1, Math.ceil((reset - Date.now()) / 1000));
  throw new HttpError(429, "You have reached the limit for now. Please try again later.", {
    "Retry-After": String(retryAfter),
  });
}
