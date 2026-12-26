import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { livekitConfig } from "@/lib/livekit";

export const INVITE_TTL_SECONDS = 60 * 60;

const payloadSchema = z.object({
  familyId: z.guid(),
  memberId: z.guid(),
  inviter: z.string().max(80),
  exp: z.number().int(),
});

export type Invite = z.infer<typeof payloadSchema>;

// The prefix keeps these signatures distinct from anything else signed with the key.
const sign = (body: string) =>
  createHmac("sha256", livekitConfig().apiSecret).update(`sutra-call-invite:v1:${body}`).digest("base64url");

/** A signed, expiring link that lets one relative join one call without an account. */
export function createInvite(invite: Omit<Invite, "exp">, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + INVITE_TTL_SECONDS;
  const body = Buffer.from(JSON.stringify({ ...invite, exp })).toString("base64url");
  return `${body}.${sign(body)}`;
}

/** Returns null for a forged, damaged or expired link. */
export function verifyInvite(token: string, now = Date.now()): Invite | null {
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra !== undefined) return null;
  const given = Buffer.from(signature);
  const expected = Buffer.from(sign(body));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const parsed = payloadSchema.safeParse(JSON.parse(Buffer.from(body, "base64url").toString()));
    if (!parsed.success || parsed.data.exp * 1000 < now) return null;
    return parsed.data;
  } catch {
    return null;
  }
}
