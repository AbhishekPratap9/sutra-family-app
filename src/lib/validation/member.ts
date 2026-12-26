import { z } from "zod";
import { LANGUAGE_CODES } from "@/lib/languages";
import { ALL_VOICES } from "@/lib/sarvam/voices";
import { isValidTimeZone } from "@/lib/security/sanitize";

const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, "Use a 24-hour time such as 22:00.");

const phone = z.preprocess(
  (value) => (typeof value === "string" ? value.replace(/[\s()-]/g, "") || null : value),
  z
    .string()
    .regex(/^\+[1-9]\d{7,14}$/, "Use international format, for example +91 followed by the number.")
    .nullable(),
);

const blankToNull = (value: unknown) =>
  typeof value === "string" ? value.trim() || null : value;

const email = z.preprocess(blankToNull, z.email("Enter a valid email address.").max(254).nullable());
const address = z.preprocess(blankToNull, z.string().max(500).nullable());

// No defaults here: in Zod 4 a default would survive `.partial()` and make a
// PATCH silently overwrite fields the caller did not send.
const memberFields = z.object({
  display_name: z.string().trim().min(1).max(80),
  relation_label: z.string().trim().min(1).max(40),
  preferred_lang: z.enum(LANGUAGE_CODES),
  timezone: z.string().max(64).refine(isValidTimeZone, "Unknown time zone."),
  phone_e164: phone,
  email,
  address,
  quiet_hours_start: time,
  quiet_hours_end: time,
  cadence_days: z.coerce.number().int().min(1).max(90),
  keyterms: z.array(z.string().trim().min(1).max(64)).max(50),
  sarvam_voice_speaker: z.string().refine((voice) => ALL_VOICES.includes(voice), "Unknown voice."),
  role: z.enum(["member", "elder"]),
});

export const createMemberSchema = memberFields
  .partial({
    preferred_lang: true,
    timezone: true,
    phone_e164: true,
    email: true,
    address: true,
    quiet_hours_start: true,
    quiet_hours_end: true,
    cadence_days: true,
    keyterms: true,
    sarvam_voice_speaker: true,
    role: true,
  })
  .extend({ family_id: z.guid().optional() });

export const updateMemberSchema = memberFields
  .partial()
  .extend({
    ai_call_consent: z.boolean().optional(),
    voice_clone_consent: z.boolean().optional(),
  })
  .strict();

export type CreateMemberInput = z.infer<typeof createMemberSchema>;
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;
