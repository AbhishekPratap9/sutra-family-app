import "server-only";
import { Redis } from "@upstash/redis";
import { getServerEnv } from "@/lib/env";

let client: Redis | null | undefined;

export function getRedis(): Redis | null {
  if (client !== undefined) return client;
  const { UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token } = getServerEnv();
  client = url && token ? new Redis({ url, token }) : null;
  return client;
}
