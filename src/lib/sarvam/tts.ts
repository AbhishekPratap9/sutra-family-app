import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { getRedis } from "@/lib/redis";
import { AUDIO_BUCKET, uploadAudio } from "@/lib/storage";
import type { ServerSupabase } from "@/lib/supabase/server";
import { SarvamError, sarvamFetch } from "./client";
import { splitText } from "./text";
import { TTS_MODEL, type TtsLanguage } from "./voices";

const ENDPOINT = "/text-to-speech";
export const TTS_MAX_CHARS = 2500;
const CACHE_TTL_SECONDS = 30 * 24 * 60 * 60;

const responseSchema = z.object({ audios: z.array(z.string().min(1)).min(1) });

export async function synthesize(input: {
  text: string;
  language: TtsLanguage;
  speaker: string;
}): Promise<Buffer<ArrayBuffer>> {
  const buffers: Buffer[] = [];
  for (const chunk of splitText(input.text, TTS_MAX_CHARS)) {
    const parsed = responseSchema.safeParse(
      await sarvamFetch(ENDPOINT, {
        body: {
          text: chunk,
          language_code: input.language,
          // Both must be explicit: the API otherwise defaults to bulbul:v3.
          model: TTS_MODEL,
          speaker: input.speaker,
          output_audio_codec: "mp3",
        },
      }),
    );
    if (!parsed.success) throw new SarvamError("bad_response", ENDPOINT);
    buffers.push(...parsed.data.audios.map((audio) => Buffer.from(audio, "base64")));
  }
  if (buffers.length === 0) throw new SarvamError("invalid_request", ENDPOINT, undefined, "empty");
  return Buffer.concat(buffers);
}

/** Scoped by family so one family's audio is never reused for another. */
export function ttsCacheKey(input: {
  familyId: string;
  speaker: string;
  language: string;
  text: string;
}): string {
  const hash = createHash("sha256")
    .update([TTS_MODEL, input.speaker, input.language, input.text].join("\u0000"))
    .digest("hex");
  return `sutra:tts:${input.familyId}:${hash}`;
}

/**
 * Stores speech for `text` at `outputPath`, copying a cached recording when one
 * exists to save credits. Cache problems never fail the request.
 */
export async function synthesizeToStorage(input: {
  supabase: ServerSupabase;
  familyId: string;
  outputPath: string;
  text: string;
  language: TtsLanguage;
  speaker: string;
}): Promise<{ cached: boolean }> {
  const redis = getRedis();
  const key = ttsCacheKey(input);

  if (redis) {
    try {
      const cachedPath = await redis.get<string>(key);
      if (cachedPath?.startsWith(`${input.familyId}/`)) {
        const { error } = await input.supabase.storage
          .from(AUDIO_BUCKET)
          .copy(cachedPath, input.outputPath);
        if (!error) return { cached: true };
      }
    } catch (error) {
      console.error("TTS cache read failed:", error instanceof Error ? error.message : error);
    }
  }

  const audio = await synthesize(input);
  await uploadAudio(input.supabase, input.outputPath, audio, "audio/mpeg");

  if (redis) {
    try {
      await redis.set(key, input.outputPath, { ex: CACHE_TTL_SECONDS });
    } catch (error) {
      console.error("TTS cache write failed:", error instanceof Error ? error.message : error);
    }
  }
  return { cached: false };
}
