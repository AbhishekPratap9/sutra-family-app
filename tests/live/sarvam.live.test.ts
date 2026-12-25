import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extractMemory } from "@/lib/sarvam/llm";
import { triage } from "@/lib/sarvam/prism";
import { transcribe } from "@/lib/sarvam/stt";
import { translate } from "@/lib/sarvam/translate";
import { synthesize } from "@/lib/sarvam/tts";
import { SPEAKER_BY_LANG, type TtsLanguage } from "@/lib/sarvam/voices";
import { sniffAudio } from "@/lib/security/audio-validation";

/** Synthetic sentences only: nothing here comes from a real family. */
// Next.js skips .env.local when NODE_ENV is "test", so load it directly.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const GREETINGS: Record<TtsLanguage, string> = {
  "hi-IN": "नमस्ते",
  "en-IN": "Hello",
  "bn-IN": "নমস্কার",
  "gu-IN": "નમસ્તે",
  "kn-IN": "ನಮಸ್ಕಾರ",
  "ml-IN": "നമസ്കാരം",
  "mr-IN": "नमस्कार",
  "od-IN": "ନମସ୍କାର",
  "pa-IN": "ਸਤ ਸ੍ਰੀ ਅਕਾਲ",
  "ta-IN": "வணக்கம்",
  "te-IN": "నమస్కారం",
};

describe.skipIf(!process.env.SARVAM_API_KEY)("live Sarvam contracts", () => {
  it("accepts the mapped speaker for every voice language", async () => {
    const failures: string[] = [];
    for (const [language, text] of Object.entries(GREETINGS) as [TtsLanguage, string][]) {
      try {
        const audio = await synthesize({ text, language, speaker: SPEAKER_BY_LANG[language] });
        if (sniffAudio(audio) !== "mp3") failures.push(`${language}: not mp3`);
      } catch (error) {
        failures.push(`${language} ${SPEAKER_BY_LANG[language]}: ${(error as Error).message}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it("turns a Hinglish clip into Tamil speech (Phase 2 gate)", async () => {
    // The "recording" is itself synthesised, so no human audio is needed.
    const clip = await synthesize({
      text: "अम्मा, मैं next weekend Jaipur आ रहा हूँ, तब साथ में dinner करेंगे।",
      language: "hi-IN",
      speaker: "shubh_enhi_companion",
    });
    const heard = await transcribe({
      audio: new Uint8Array(clip),
      mimeType: "audio/mpeg",
      filename: "clip.mp3",
      keyterms: ["Jaipur"],
    });
    console.log("saaras:v4 heard:", heard.languageCode, heard.transcript);
    expect(heard.languageCode).toBe("hi-IN");
    expect(heard.transcript).toMatch(/Jaipur|जयपुर/);

    const tamil = await translate({
      text: heard.transcript,
      sourceLang: heard.languageCode,
      targetLang: "ta-IN",
    });
    console.log(`${tamil.model}:`, tamil.text);
    expect(tamil.model).toBe("mayura:v1");
    expect(tamil.text).toMatch(/[\u0B80-\u0BFF]/);

    const speech = await synthesize({
      text: tamil.text,
      language: "ta-IN",
      speaker: SPEAKER_BY_LANG["ta-IN"],
    });
    console.log("bulbul:v4-flash mp3 bytes:", speech.length);
    expect(sniffAudio(speech)).toBe("mp3");
    expect(speech.length).toBeGreaterThan(5_000);
  });

  it("translates into a text-only language with Sarvam Translate", async () => {
    const result = await translate({
      text: "I will visit next weekend.",
      sourceLang: "en-IN",
      targetLang: "ur-IN",
    });
    console.log(`${result.model}:`, result.text);
    expect(result.model).toBe("sarvam-translate:v1");
    expect(result.text).toMatch(/[\u0600-\u06FF]/);
  });
});

describe.skipIf(!process.env.SARVAM_API_KEY)("live intelligence contracts", () => {
  const message =
    "Beta, doctor ne kaha hai agle hafte knee ka operation karna padega. Thoda darr lag raha hai.";

  it("gets schema-valid memory from sarvam-105b", async () => {
    const result = await extractMemory(message);
    console.log("sarvam-105b:", JSON.stringify(result.summary));
    expect(result.fallback).toBe(false);
  });

  it("gets triage probabilities from sarvam-prism", async () => {
    const flags = await triage(message);
    console.log("sarvam-prism:", JSON.stringify(flags));
    expect(flags.needs_followup).toBeGreaterThan(0.5);
    expect(flags.urgency.label).not.toBe("routine");
  });
});
