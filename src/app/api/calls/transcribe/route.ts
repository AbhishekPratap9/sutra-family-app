import {
  assertSameOrigin,
  HttpError,
  parseUuid,
  requireApiUser,
  route,
} from "@/lib/http";
import { resolveCallRoom } from "@/lib/livekit";
import { transcribe } from "@/lib/sarvam/stt";
import { assertContentLength, validateAudioFile } from "@/lib/security/audio-validation";
import { enforceRateLimit } from "@/lib/security/rate-limit";

export const maxDuration = 60;

/** Turns one short piece of a call into text. The piece itself is not stored. */
export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const { supabase, user } = await requireApiUser();
  await enforceRateLimit("callSegment", user.id);
  assertContentLength(request);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new HttpError(400, "Expected a multipart form upload.");
  }
  const room = await resolveCallRoom(supabase, parseUuid(String(form.get("roomId") ?? "")));
  const audio = await validateAudioFile(form.get("file"));

  const heard = await transcribe({
    audio: audio.bytes,
    mimeType: audio.mimeType,
    filename: `call.${audio.ext}`,
    keyterms: room.member?.keyterms,
  });
  return Response.json({ text: heard.transcript });
});
