import "server-only";
import { createHash } from "node:crypto";
import { AccessToken, TrackSource } from "livekit-server-sdk";
import { publicEnv } from "@/lib/env.public";
import { ConfigError, getServerEnv, requireServerEnv } from "@/lib/env";
import { HttpError } from "@/lib/http";
import type { FamilyMemberRow } from "@/lib/supabase/database.types";
import type { ServerSupabase } from "@/lib/supabase/server";

export const TOKEN_TTL = "30m";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const ROOM_NAME = new RegExp(`^family-(${UUID})-(${UUID})$`, "i");

export function roomName(familyId: string, roomId: string): string {
  return `family-${familyId}-${roomId}`;
}

export function parseRoomName(name: string): { familyId: string; roomId: string } | null {
  const match = ROOM_NAME.exec(name);
  return match ? { familyId: match[1]!, roomId: match[2]! } : null;
}

export function livekitConfig() {
  const url = publicEnv.NEXT_PUBLIC_LIVEKIT_URL ?? getServerEnv().LIVEKIT_URL;
  if (!url) throw new ConfigError(["NEXT_PUBLIC_LIVEKIT_URL"]);
  const env = requireServerEnv("LIVEKIT_API_KEY", "LIVEKIT_API_SECRET");
  return { url, apiKey: env.LIVEKIT_API_KEY, apiSecret: env.LIVEKIT_API_SECRET };
}

export async function mintToken(input: {
  familyId: string;
  roomId: string;
  identity: string;
  name: string;
}): Promise<{ token: string; serverUrl: string; roomName: string }> {
  const { url, apiKey, apiSecret } = livekitConfig();
  const room = roomName(input.familyId, input.roomId);
  const token = new AccessToken(apiKey, apiSecret, {
    identity: input.identity,
    name: input.name,
    ttl: TOKEN_TTL,
  });
  token.addGrant({
    roomJoin: true,
    room,
    canPublish: true,
    canSubscribe: true,
    // Calls are voice only: the server refuses camera and screen tracks.
    canPublishSources: [TrackSource.MICROPHONE],
  });
  return { token: await token.toJwt(), serverUrl: url, roomName: room };
}

export type CallRoom = {
  familyId: string;
  roomId: string;
  /** Set for a one-to-one room; null for a whole-family room. */
  member: FamilyMemberRow | null;
  title: string;
};

/**
 * A room id is either a member id (one-to-one) or a family id (family circle).
 * Lookups are RLS-scoped, which is the membership check.
 */
export async function resolveCallRoom(
  supabase: ServerSupabase,
  roomId: string,
): Promise<CallRoom> {
  const { data: member } = await supabase
    .from("family_members")
    .select("*")
    .eq("id", roomId)
    .maybeSingle();
  if (member) {
    return { familyId: member.family_id, roomId, member, title: member.display_name };
  }
  const { data: family } = await supabase
    .from("families")
    .select("id, name")
    .eq("id", roomId)
    .maybeSingle();
  if (family) return { familyId: family.id, roomId, member: null, title: family.name };
  throw new HttpError(404, "Call room not found.");
}

/** Stable id so the browser and the webhook record one call only once. */
export function callInteractionId(roomSid: string, memberId: string): string {
  const hex = createHash("sha256").update(`${roomSid}:${memberId}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
