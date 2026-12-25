import { randomUUID } from "node:crypto";
import { getMemberOr404 } from "@/lib/family";
import {
  assertSameOrigin,
  HttpError,
  parseUuid,
  requireApiUser,
  route,
} from "@/lib/http";
import { transcribe } from "@/lib/sarvam/stt";
import { translate } from "@/lib/sarvam/translate";
import { synthesizeToStorage } from "@/lib/sarvam/tts";
import { isTtsLanguage, resolveSpeaker } from "@/lib/sarvam/voices";
import { assertContentLength, validateAudioFile } from "@/lib/security/audio-validation";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { removeAudio, signAudioUrls, uploadAudio } from "@/lib/storage";

export const maxDuration = 60;

export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const { supabase, user } = await requireApiUser();
  await enforceRateLimit("voiceLetter", user.id);
  assertContentLength(request);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new HttpError(400, "Expected a multipart form upload.");
  }
  // RLS-scoped lookup: a member of another family reads as not found.
  const member = await getMemberOr404(supabase, parseUuid(String(form.get("memberId") ?? "")));
  const audio = await validateAudioFile(form.get("file"));
  const declared = Number(form.get("durationSec") ?? 0);
  const durationSec = Math.round(
    Math.min(30, Math.max(0, audio.durationSec ?? (Number.isFinite(declared) ? declared : 0))),
  );

  const familyId = member.family_id;
  const interactionId = randomUUID();
  const sourcePath = `${familyId}/${interactionId}-src.${audio.ext}`;
  const ttsPath = `${familyId}/${interactionId}-tts.mp3`;
  const targetLang = member.preferred_lang;
  const warnings: string[] = [];
  const uploaded: string[] = [];

  try {
    await uploadAudio(supabase, sourcePath, audio.bytes, audio.mimeType);
    uploaded.push(sourcePath);

    const transcription = await transcribe({
      audio: audio.bytes,
      mimeType: audio.mimeType,
      filename: `letter.${audio.ext}`,
      keyterms: member.keyterms,
      mode: "codemix",
    });
    if (!transcription.transcript) {
      throw new HttpError(422, "We could not hear any speech. Please record again.");
    }

    const sourceLang = transcription.languageCode;
    const translated =
      sourceLang === targetLang
        ? transcription.transcript
        : (await translate({ text: transcription.transcript, sourceLang, targetLang })).text;

    let translatedPath: string | null = null;
    if (isTtsLanguage(targetLang)) {
      try {
        await synthesizeToStorage({
          supabase,
          familyId,
          outputPath: ttsPath,
          text: translated,
          language: targetLang,
          speaker: resolveSpeaker(targetLang, member.sarvam_voice_speaker),
        });
        translatedPath = ttsPath;
        uploaded.push(ttsPath);
      } catch (error) {
        // The words still reach the family even if speech synthesis fails.
        console.error(error instanceof Error ? error.message : error);
        warnings.push("The spoken version could not be created; the translated text is saved.");
      }
    }

    const { data: interaction, error } = await supabase
      .from("interactions")
      .insert({
        id: interactionId,
        family_id: familyId,
        member_id: member.id,
        created_by: user.id,
        channel: "voice_letter",
        direction: "outbound",
        duration_sec: durationSec,
        source_audio_path: sourcePath,
        translated_audio_path: translatedPath,
        source_lang: sourceLang,
        target_lang: targetLang,
        transcript_raw: transcription.transcript,
        transcript_translated: translated,
      })
      .select("*")
      .single();
    if (error) throw new Error(`Could not save the voice letter: ${error.message}`);

    const { error: contactError } = await supabase
      .from("family_members")
      .update({ last_contact_at: new Date().toISOString() })
      .eq("id", member.id);
    if (contactError) console.error("Could not update last contact:", contactError.message);

    const urls = await signAudioUrls(supabase, [sourcePath, translatedPath]);
    return Response.json(
      {
        interaction,
        audio: {
          original: urls.get(sourcePath) ?? null,
          translated: translatedPath ? (urls.get(translatedPath) ?? null) : null,
        },
        warnings,
      },
      { status: 201 },
    );
  } catch (error) {
    // Leave no orphaned recordings behind.
    await removeAudio(supabase, uploaded).catch((cleanup) => console.error(cleanup.message));
    throw error;
  }
});
