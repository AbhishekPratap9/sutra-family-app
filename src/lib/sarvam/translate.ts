import "server-only";
import type { SarvamAI } from "sarvamai";
import { findLanguage } from "@/lib/languages";
import { errorCodeForStatus, getSarvamClient, SarvamError } from "./client";
import { splitText } from "./text";

const ENDPOINT = "/translate";

export type Translation = { text: string; model: "mayura:v1" | "sarvam-translate:v1" };

/** Mayura covers the same 11 languages as the voice pipeline. */
function isMayuraLanguage(code: string): boolean {
  return findLanguage(code)?.voice ?? false;
}

function statusOf(error: unknown): number | undefined {
  const status = (error as { statusCode?: unknown } | null)?.statusCode;
  return typeof status === "number" ? status : undefined;
}

async function call(request: SarvamAI.TranslationRequest): Promise<string> {
  try {
    const response = await getSarvamClient().text.translate(request, {
      maxRetries: 1,
      abortSignal: AbortSignal.timeout(30_000),
    });
    return response.translated_text;
  } catch (error) {
    if (error instanceof Error && error.name === "ConfigError") throw error;
    const status = statusOf(error);
    throw new SarvamError(status ? errorCodeForStatus(status) : "network", ENDPOINT, status);
  }
}

export async function translate(input: {
  text: string;
  sourceLang: string | null;
  targetLang: string;
}): Promise<Translation> {
  const { sourceLang, targetLang } = input;
  const mayura =
    isMayuraLanguage(targetLang) && (sourceLang === null || isMayuraLanguage(sourceLang));
  const model = mayura ? ("mayura:v1" as const) : ("sarvam-translate:v1" as const);

  // Only Mayura can auto-detect; Sarvam Translate needs an explicit source.
  if (!mayura && sourceLang === null) {
    throw new SarvamError("invalid_request", ENDPOINT, undefined, "unknown source language");
  }

  const parts: string[] = [];
  for (const chunk of splitText(input.text, mayura ? 1000 : 2000)) {
    const base = {
      input: chunk,
      source_language_code: (sourceLang ?? "auto") as SarvamAI.TranslateSourceLanguage,
      target_language_code: targetLang as SarvamAI.TranslateTargetLanguage,
      model,
    };
    if (!mayura) {
      parts.push(await call({ ...base, mode: "formal" }));
      continue;
    }
    try {
      // Family messages should sound warm rather than bureaucratic.
      parts.push(await call({ ...base, mode: "modern-colloquial" }));
    } catch (error) {
      const unsupported = error instanceof SarvamError && error.code === "invalid_request";
      if (!unsupported) throw error;
      parts.push(await call({ ...base, mode: "formal" }));
    }
  }
  return { text: parts.join(" "), model };
}
