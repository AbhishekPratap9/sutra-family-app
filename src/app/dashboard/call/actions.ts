"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { callInteractionId, resolveCallRoom } from "@/lib/livekit";

const schema = z.object({
  roomId: z.guid(),
  roomSid: z.string().regex(/^[A-Za-z0-9_-]{3,64}$/),
  durationSec: z.number().int().min(0).max(14_400),
  spoke: z.boolean(),
  notes: z.string().max(60_000),
  /** Who was on a family-circle call; ignored for one-to-one rooms. */
  memberIds: z.array(z.guid()).max(20),
});

export type LogCallInput = z.infer<typeof schema>;

export async function logCall(
  input: LogCallInput,
): Promise<{ error?: string; interactionIds?: string[] }> {
  const { supabase, user } = await requireUser();
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { error: "Could not save that call." };
  const { roomId, roomSid, durationSec, spoke, notes, memberIds } = parsed.data;

  let room;
  try {
    room = await resolveCallRoom(supabase, roomId);
  } catch {
    return { error: "Call room not found." };
  }

  let members: { id: string }[] = room.member ? [{ id: room.member.id }] : [];
  if (!room.member) {
    const { data } = await supabase
      .from("family_members")
      .select("id, user_id")
      .eq("family_id", room.familyId);
    members = (data ?? []).filter((m) => memberIds.includes(m.id) && m.user_id !== user.id);
  }
  if (members.length === 0) return { error: "Choose who was on the call." };

  const interactionIds: string[] = [];
  for (const member of members) {
    const id = callInteractionId(roomSid, member.id);
    const details = { duration_sec: durationSec, transcript_raw: notes.trim() || null };
    let { error } = await supabase.from("interactions").insert({
      id,
      family_id: room.familyId,
      member_id: member.id,
      created_by: user.id,
      channel: "webrtc",
      direction: "outbound",
      ...details,
    });
    // The room-finished webhook may have recorded it first.
    if (error?.code === "23505") {
      ({ error } = await supabase.from("interactions").update(details).eq("id", id));
    }
    if (error) return { error: "Could not save that call." };
    if (spoke) {
      await supabase
        .from("family_members")
        .update({ last_contact_at: new Date().toISOString() })
        .eq("id", member.id);
    }
    interactionIds.push(id);
    revalidatePath(`/dashboard/family/${member.id}`);
  }
  revalidatePath("/dashboard");
  return { interactionIds };
}

const recordingSchema = z.object({
  interactionId: z.guid(),
  ext: z.enum(["webm", "m4a", "ogg"]),
});

/** Points a logged call at the recording the browser has just uploaded. */
export async function attachRecording(
  input: z.infer<typeof recordingSchema>,
): Promise<{ error?: string }> {
  const { supabase } = await requireUser();
  const parsed = recordingSchema.safeParse(input);
  if (!parsed.success) return { error: "Could not save the recording." };
  const { interactionId, ext } = parsed.data;

  const { data: interaction } = await supabase
    .from("interactions")
    .select("family_id, member_id")
    .eq("id", interactionId)
    .maybeSingle();
  if (!interaction) return { error: "Call not found." };

  // Built here, never taken from the browser.
  // Directly in the family folder, where "delete all my data" looks.
  const path = `${interaction.family_id}/${interactionId}-call.${ext}`;
  const { error } = await supabase
    .from("interactions")
    .update({ source_audio_path: path })
    .eq("id", interactionId);
  if (error) return { error: "Could not save the recording." };
  revalidatePath(`/dashboard/family/${interaction.member_id}`);
  return {};
}
