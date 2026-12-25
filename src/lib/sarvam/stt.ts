import "server-only";
import { z } from "zod";
import { SarvamError, sarvamFetch } from "./client";

export const STT_MODEL = "saaras:v4";
const ENDPOINT = "/speech-to-text";

const responseSchema = z.object({
  request_id: z.string().nullish(),
  transcript: z.string(),
  language_code: z.string().nullish(),
  language_probability: z.number().nullish(),
});

export type Transcription = {
  requestId: string | null;
  transcript: string;
  languageCode: string | null;
  languageProbability: number | null;
};

/** Saaras accepts at most 50 keyterms of up to 64 characters. */
export function normaliseKeyterms(terms: readonly string[]): string[] {
  const cleaned = terms.map((term) => term.trim().slice(0, 64)).filter(Boolean);
  return [...new Set(cleaned)].slice(0, 50);
}

export async function transcribe(input: {
  audio: Uint8Array<ArrayBuffer>;
  mimeType: string;
  filename: string;
  keyterms?: readonly string[];
  mode?: "codemix" | "transcribe" | "translate";
}): Promise<Transcription> {
  const form = new FormData();
  form.append("file", new Blob([input.audio], { type: input.mimeType }), input.filename);
  form.append("model", STT_MODEL);
  form.append("mode", input.mode ?? "codemix");
  const keyterms = normaliseKeyterms(input.keyterms ?? []);
  if (keyterms.length > 0) form.append("keyterms", JSON.stringify(keyterms));

  const parsed = responseSchema.safeParse(await sarvamFetch(ENDPOINT, { body: form }));
  if (!parsed.success) throw new SarvamError("bad_response", ENDPOINT);
  return {
    requestId: parsed.data.request_id ?? null,
    transcript: parsed.data.transcript.trim(),
    languageCode: parsed.data.language_code ?? null,
    languageProbability: parsed.data.language_probability ?? null,
  };
}
