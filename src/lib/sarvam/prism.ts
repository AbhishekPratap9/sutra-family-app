import "server-only";
import { z } from "zod";
import {
  CONFIDENCE_THRESHOLD,
  MOOD_LABELS,
  URGENCY_LABELS,
  type PrismFlags,
} from "@/lib/intelligence";
import { PRISM_TIMEOUT_MS, SarvamError, sarvamFetch } from "./client";

export const PRISM_MODEL = "sarvam-prism";
const ENDPOINT = "/v2/systemone";
/** Far below Prism's 32,768-token limit, even for Indic scripts. */
const MAX_STATE_CHARS = 8000;

/**
 * Question fields follow the SystemOne types in sarvamai 1.1.25: unknown keys
 * inside a question are rejected, and `temperature`, `max_tokens` and `stream`
 * must not be sent.
 */
export function buildPrismRequest(transcript: string) {
  return {
    model: PRISM_MODEL,
    state: transcript.slice(0, MAX_STATE_CHARS),
    questions: {
      needs_followup: {
        type: "noul" as const,
        instructions:
          "This is a message in a family. Does it mention something a relative should follow up on?",
      },
      urgency: {
        type: "choice" as const,
        instructions: "How soon should a relative check in about this message?",
        criteria: {
          routine: "Everyday news; the usual next call is fine.",
          soon: "A worry, plan or health matter worth checking on within a few days.",
          urgent_care: "Possible danger, injury or serious illness needing attention now.",
        },
      },
      mood: {
        type: "score" as const,
        instructions: "Rate the speaker's mood.",
        criteria: [
          "distressed",
          "a bit low or worried",
          "neutral",
          "content",
          "joyful",
        ],
      },
    },
  };
}

const probability = z.number().min(0).max(1);
const responseSchema = z.object({
  answers: z.object({
    needs_followup: z.object({ noul: probability }),
    urgency: z.object({
      choice: z.enum(URGENCY_LABELS),
      probabilities: z.record(z.string(), probability),
    }),
    mood: z.object({ probabilities: z.record(z.string(), probability) }),
  }),
});

export function parsePrismResponse(raw: unknown): PrismFlags {
  const parsed = responseSchema.safeParse(raw);
  if (!parsed.success) throw new SarvamError("bad_response", ENDPOINT);
  const { needs_followup, urgency, mood } = parsed.data.answers;

  const [level, moodProbability] = MOOD_LABELS.map(
    (_, index) => [index, mood.probabilities[String(index)] ?? 0] as const,
  ).reduce((best, next) => (next[1] > best[1] ? next : best));
  const urgencyProbability = urgency.probabilities[urgency.choice] ?? 0;

  return {
    needs_followup: needs_followup.noul,
    urgency: {
      label: urgency.choice,
      probability: urgencyProbability,
      probabilities: urgency.probabilities,
    },
    mood: { level, label: MOOD_LABELS[level]!, probability: moodProbability },
    confidence: urgencyProbability >= CONFIDENCE_THRESHOLD ? "high" : "review",
  };
}

export async function triage(
  transcript: string,
  options: { timeoutMs?: number } = {},
): Promise<PrismFlags> {
  return parsePrismResponse(
    await sarvamFetch(ENDPOINT, {
      body: buildPrismRequest(transcript),
      timeoutMs: options.timeoutMs ?? PRISM_TIMEOUT_MS,
    }),
  );
}
