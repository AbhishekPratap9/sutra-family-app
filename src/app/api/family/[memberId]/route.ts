import { getMemberOr404 } from "@/lib/family";
import {
  assertSameOrigin,
  HttpError,
  parseJson,
  parseUuid,
  requireApiUser,
  route,
} from "@/lib/http";
import { removeAudio } from "@/lib/storage";
import type { FamilyMemberRow } from "@/lib/supabase/database.types";
import { updateMemberSchema } from "@/lib/validation/member";

type Context = { params: Promise<{ memberId: string }> };

export const GET = route(async (_request: Request, context: Context) => {
  const { supabase } = await requireApiUser();
  const { memberId } = await context.params;
  const member = await getMemberOr404(supabase, parseUuid(memberId));
  return Response.json({ member });
});

export const PATCH = route(async (request: Request, context: Context) => {
  assertSameOrigin(request);
  const { supabase } = await requireApiUser();
  const { memberId } = await context.params;
  const existing = await getMemberOr404(supabase, parseUuid(memberId));
  const { ai_call_consent, voice_clone_consent, ...fields } = await parseJson(
    request,
    updateMemberSchema,
  );

  const update: Partial<FamilyMemberRow> = { ...fields };
  // Consent timestamps are always set by the server, never taken from input.
  const now = new Date().toISOString();
  if (ai_call_consent !== undefined) {
    update.ai_call_consent_at = ai_call_consent ? (existing.ai_call_consent_at ?? now) : null;
  }
  if (voice_clone_consent !== undefined) {
    update.voice_clone_consent_at = voice_clone_consent
      ? (existing.voice_clone_consent_at ?? now)
      : null;
  }
  if (Object.keys(update).length === 0) throw new HttpError(400, "Nothing to update.");

  const { data, error } = await supabase
    .from("family_members")
    .update(update)
    .eq("id", existing.id)
    .select("*")
    .single();
  if (error) {
    if (error.code === "42501") throw new HttpError(403, "You cannot change those details.");
    throw new Error(`Could not update member: ${error.message}`);
  }
  return Response.json({ member: data });
});

export const DELETE = route(async (request: Request, context: Context) => {
  assertSameOrigin(request);
  const { supabase, user } = await requireApiUser();
  const { memberId } = await context.params;
  const member = await getMemberOr404(supabase, parseUuid(memberId));
  if (member.user_id === user.id) {
    throw new HttpError(400, "You cannot remove yourself. Use Settings to delete your data.");
  }

  // Rows cascade with the member, but storage objects do not.
  const { data: interactions, error: listError } = await supabase
    .from("interactions")
    .select("source_audio_path, translated_audio_path")
    .eq("member_id", member.id);
  if (listError) throw new Error(`Could not list audio: ${listError.message}`);
  await removeAudio(
    supabase,
    interactions
      .flatMap((row) => [row.source_audio_path, row.translated_audio_path])
      .filter((path): path is string => Boolean(path)),
  );

  const { data, error } = await supabase
    .from("family_members")
    .delete()
    .eq("id", member.id)
    .select("id");
  if (error) throw new Error(`Could not remove member: ${error.message}`);
  if (data.length === 0) throw new HttpError(403, "You cannot remove this member.");
  return Response.json({ ok: true });
});
