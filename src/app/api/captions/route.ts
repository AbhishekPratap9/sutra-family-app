import {
  assertSameOrigin,
  HttpError,
  parseUuid,
  requireApiUser,
  route,
} from "@/lib/http";
import { resolveCallRoom } from "@/lib/livekit";
import { transcribe } from "@/lib/sarvam/stt";
import { translate } from "@/lib/sarvam/translate";
import { assertContentLength, validateAudioFile } from "@/lib/security/audio-validation";
import { enforceRateLimit } from "@/lib/security/rate-limit";

export const maxDuration = 60;

/**
 * Turn-based captions over REST, for when no streaming caption worker is
 * deployed. Nothing is stored.
 */
export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const { supabase, user } = await requireApiUser();
  await enforceRateLimit("caption", user.id);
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
    filename: `caption.${audio.ext}`,
    keyterms: room.member?.keyterms,
  });
  if (!heard.transcript) throw new HttpError(422, "No speech was heard.");

  const target = room.member?.preferred_lang;
  let translated: string | null = null;
  if (target && heard.languageCode !== target) {
    try {
      translated = (
        await translate({ text: heard.transcript, sourceLang: heard.languageCode, targetLang: target })
      ).text;
    } catch (error) {
      // The original caption is still useful.
      console.error(error instanceof Error ? error.message : error);
    }
  }

  return Response.json({
    original: heard.transcript,
    translated,
    language: translated ? target : heard.languageCode,
  });
});
