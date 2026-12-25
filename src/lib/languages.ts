/**
 * `voice: true` languages support the full voice-letter pipeline (translation
 * plus Bulbul TTS). The rest are text-only through Sarvam Translate.
 */
export const LANGUAGES = [
  { code: "hi-IN", label: "Hindi", native: "हिन्दी", voice: true },
  { code: "en-IN", label: "English (India)", native: "English", voice: true },
  { code: "bn-IN", label: "Bengali", native: "বাংলা", voice: true },
  { code: "gu-IN", label: "Gujarati", native: "ગુજરાતી", voice: true },
  { code: "kn-IN", label: "Kannada", native: "ಕನ್ನಡ", voice: true },
  { code: "ml-IN", label: "Malayalam", native: "മലയാളം", voice: true },
  { code: "mr-IN", label: "Marathi", native: "मराठी", voice: true },
  { code: "od-IN", label: "Odia", native: "ଓଡ଼ିଆ", voice: true },
  { code: "pa-IN", label: "Punjabi", native: "ਪੰਜਾਬੀ", voice: true },
  { code: "ta-IN", label: "Tamil", native: "தமிழ்", voice: true },
  { code: "te-IN", label: "Telugu", native: "తెలుగు", voice: true },
  { code: "as-IN", label: "Assamese", native: "অসমীয়া", voice: false },
  { code: "brx-IN", label: "Bodo", native: "बड़ो", voice: false },
  { code: "doi-IN", label: "Dogri", native: "डोगरी", voice: false },
  { code: "kok-IN", label: "Konkani", native: "कोंकणी", voice: false },
  { code: "ks-IN", label: "Kashmiri", native: "کٲشُر", voice: false },
  { code: "mai-IN", label: "Maithili", native: "मैथिली", voice: false },
  { code: "mni-IN", label: "Manipuri", native: "মৈতৈলোন্", voice: false },
  { code: "ne-IN", label: "Nepali", native: "नेपाली", voice: false },
  { code: "sa-IN", label: "Sanskrit", native: "संस्कृतम्", voice: false },
  { code: "sat-IN", label: "Santali", native: "ᱥᱟᱱᱛᱟᱲᱤ", voice: false },
  { code: "sd-IN", label: "Sindhi", native: "سنڌي", voice: false },
  { code: "ur-IN", label: "Urdu", native: "اردو", voice: false },
] as const;

export type LanguageCode = (typeof LANGUAGES)[number]["code"];

export const LANGUAGE_CODES = LANGUAGES.map((language) => language.code) as [
  LanguageCode,
  ...LanguageCode[],
];

export function findLanguage(code: string) {
  return LANGUAGES.find((language) => language.code === code);
}

export function languageName(code: string | null | undefined): string {
  if (!code) return "Unknown";
  return findLanguage(code)?.label ?? code;
}

export function isVoiceLanguage(code: string): boolean {
  return findLanguage(code)?.voice ?? false;
}
