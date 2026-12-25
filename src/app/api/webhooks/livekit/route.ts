import { RoomServiceClient, WebhookReceiver, type WebhookEvent } from "livekit-server-sdk";
import { errorResponse } from "@/lib/http";
import { callInteractionId, livekitConfig, parseRoomName } from "@/lib/livekit";
import { createAdminClient, type AdminSupabase } from "@/lib/supabase/admin";

const MAX_CALL_SECONDS = 4 * 60 * 60;

/** Returns false if the key was already recorded. */
async function recordOnce(admin: AdminSupabase, key: string): Promise<boolean> {
  const { error } = await admin
    .from("webhook_events")
    .insert({ event_id: key, provider: "livekit" });
  if (!error) return true;
  if (error.code === "23505") return false;
  throw new Error(`Could not record webhook event: ${error.message}`);
}

/** Notes that two or more people were in the room, so it was a real call. */
async function noteCompany(admin: AdminSupabase, event: WebhookEvent) {
  const room = event.room;
  if (!room || !parseRoomName(room.name)) return;
  const { url, apiKey, apiSecret } = livekitConfig();
  const service = new RoomServiceClient(url.replace(/^ws/, "http"), apiKey, apiSecret);
  const participants = await service.listParticipants(room.name);
  if (participants.length >= 2) await recordOnce(admin, `livekit:company:${room.sid}`);
}

/**
 * Backstop for calls the browser never logged (closed tab, lost network).
 * Family-circle rooms are skipped: only the caller knows who was there.
 */
async function logFinishedRoom(admin: AdminSupabase, event: WebhookEvent) {
  const room = event.room;
  const parsed = room ? parseRoomName(room.name) : null;
  if (!room || !parsed || parsed.roomId === parsed.familyId) return;

  const { data: company } = await admin
    .from("webhook_events")
    .select("event_id")
    .eq("event_id", `livekit:company:${room.sid}`)
    .maybeSingle();
  if (!company) return;

  const { data: member } = await admin
    .from("family_members")
    .select("id")
    .eq("id", parsed.roomId)
    .eq("family_id", parsed.familyId)
    .maybeSingle();
  if (!member) return;

  const duration = Math.min(
    MAX_CALL_SECONDS,
    Math.max(0, Number(event.createdAt) - Number(room.creationTime)),
  );
  const id = callInteractionId(room.sid, member.id);
  const { error } = await admin.from("interactions").insert({
    id,
    family_id: parsed.familyId,
    member_id: member.id,
    channel: "webrtc",
    direction: "outbound",
    duration_sec: duration,
  });
  if (error?.code === "23505") {
    // The browser's timer is more precise: only fill a missing duration.
    await admin.from("interactions").update({ duration_sec: duration }).eq("id", id).eq("duration_sec", 0);
  } else if (error) {
    throw new Error(`Could not log call: ${error.message}`);
  }
  await admin
    .from("family_members")
    .update({ last_contact_at: new Date().toISOString() })
    .eq("id", member.id);
}

export async function POST(request: Request) {
  try {
    const { apiKey, apiSecret } = livekitConfig();
    // The signature covers the raw body, sent as application/webhook+json.
    const body = await request.text();
    let event: WebhookEvent;
    try {
      event = await new WebhookReceiver(apiKey, apiSecret).receive(
        body,
        request.headers.get("authorization") ?? undefined,
      );
    } catch {
      return Response.json({ error: "Invalid signature." }, { status: 401 });
    }

    const admin = createAdminClient();
    const key = `livekit:${event.id}`;
    if (!(await recordOnce(admin, key))) return Response.json({ ok: true, duplicate: true });

    try {
      if (event.event === "participant_joined") await noteCompany(admin, event);
      if (event.event === "room_finished") await logFinishedRoom(admin, event);
    } catch (error) {
      // Forget the event so LiveKit's retry is processed.
      await admin.from("webhook_events").delete().eq("event_id", key);
      throw error;
    }
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
