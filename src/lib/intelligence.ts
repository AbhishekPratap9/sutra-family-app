/**
 * Shapes stored in interactions.summary_json and interactions.prism_flags.
 * Safe to import from client components.
 */
import { z } from "zod";

export const SummarySchema = z.object({
  summary: z.string().max(400),
  topics: z.array(z.string().max(60)).max(5),
  memory_facts: z
    .array(
      z.object({
        fact_text: z.string().max(200),
        due_date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable(),
      }),
    )
    .max(5),
  next_call_starters: z.array(z.string().max(160)).min(1).max(3),
});

export type Summary = z.infer<typeof SummarySchema>;

/**
 * Only answers at or above this probability are highlighted automatically.
 * Indian-language decisions clear 0.9 far less often than English ones.
 */
export const CONFIDENCE_THRESHOLD = 0.85;

export const URGENCY_LABELS = ["routine", "soon", "urgent_care"] as const;
export const MOOD_LABELS = ["Distressed", "A bit low", "Neutral", "Content", "Joyful"] as const;

const probability = z.number().min(0).max(1);

export const PrismFlagsSchema = z.object({
  needs_followup: probability,
  urgency: z.object({
    label: z.enum(URGENCY_LABELS),
    probability,
    probabilities: z.record(z.string(), probability),
  }),
  mood: z.object({
    level: z.number().int().min(0).max(4),
    label: z.enum(MOOD_LABELS),
    probability,
  }),
  confidence: z.enum(["high", "review"]),
});

export type PrismFlags = z.infer<typeof PrismFlagsSchema>;

export function parseSummary(value: unknown): Summary | null {
  const parsed = SummarySchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function parsePrismFlags(value: unknown): PrismFlags | null {
  const parsed = PrismFlagsSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
