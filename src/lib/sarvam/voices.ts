/**
 * bulbul:v4-flash persona IDs, taken from the `TextToSpeechSpeaker` list shipped
 * in sarvamai 1.1.25. Names follow `<name>_<language>_<style>`.
 */
export const TTS_MODEL = "bulbul:v4-flash";

export const VOICES_BY_LANG = {
  "hi-IN": [
    "roopa_hi_companion",
    "shalini_hi_companion",
    "kabir_hi_conversational",
    "shubh_enhi_companion",
    "simran_enhi_companion",
  ],
  "en-IN": [
    "simran_en_customer",
    "aparna_en_companion",
    "dev_en_conversational",
    "shubh_enhi_companion",
    "simran_enhi_companion",
  ],
  "bn-IN": ["roopa_bn_conversational", "arnab_bn_conversation"],
  "gu-IN": ["pooja_gu_conversational", "bhavik_gu_conversation"],
  "kn-IN": ["chaitra_kn_conversation", "chetan_kn_conversation"],
  "mr-IN": ["ishita_mr_conversational", "nilesh_mr_conversation"],
  "pa-IN": ["anand_pa_conversation", "harpreet_pa_narration"],
  "ta-IN": ["vijay_ta_narration", "gokul_ta_narration"],
  "te-IN": ["kavitha_te_conversation", "tarun_te_narration"],
  // The catalogue has no native Malayalam or Odia persona yet.
  "ml-IN": ["shubh_enhi_companion", "simran_enhi_companion"],
  "od-IN": ["shubh_enhi_companion", "simran_enhi_companion"],
} as const satisfies Record<string, readonly string[]>;

export type TtsLanguage = keyof typeof VOICES_BY_LANG;

export const SPEAKER_BY_LANG: Record<TtsLanguage, string> = Object.fromEntries(
  Object.entries(VOICES_BY_LANG).map(([language, voices]) => [language, voices[0]]),
) as Record<TtsLanguage, string>;

export const ALL_VOICES: string[] = [...new Set<string>(Object.values(VOICES_BY_LANG).flat())];

export function isTtsLanguage(code: string): code is TtsLanguage {
  return Object.prototype.hasOwnProperty.call(VOICES_BY_LANG, code);
}

/** Use the member's chosen voice when it speaks the target language. */
export function resolveSpeaker(language: TtsLanguage, preferred?: string | null): string {
  const voices: readonly string[] = VOICES_BY_LANG[language];
  return preferred && voices.includes(preferred) ? preferred : SPEAKER_BY_LANG[language];
}

export function voiceLabel(voice: string): string {
  const [name = voice, , ...style] = voice.split("_");
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} (${style.join(" ")})`;
}
