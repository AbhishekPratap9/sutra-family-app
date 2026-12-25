import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

/** Constant-time comparison that does not leak the secret's length. */
export function secretMatches(provided: string | null | undefined, expected: string): boolean {
  if (!provided) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(provided), digest(expected));
}

export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  return header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : null;
}
