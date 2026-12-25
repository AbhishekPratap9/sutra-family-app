import { z } from "zod";
import { analyseTranscript, saveAnalysis } from "@/lib/analysis";
import { requireServerEnv } from "@/lib/env";
import { errorResponse } from "@/lib/http";
import { bearerToken, secretMatches } from "@/lib/security/secrets";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;

/**
 * ASSUMED payload: the Voice Agent callback format is not in the build spec or
 * the installed SDKs. Check it against Sarvam's documentation, and how Sarvam
 * sends the shared secret, before enabling outbound calls.
 */
const payloadSchema = z.object({
  event_id: z.string().min(1).max(200),
  member_id: z.guid(),
  duration_sec: z.number().int().min(0).max(14_400).default(0),
  transcript: z.union([
    z.string().max(20_000),
    z.array(z.object({ role: z.string(), content: z.string().max(4000) })).max(200),
  ]),
});

export async function POST(request: Request) {
  try {
    const { SARVAM_WEBHOOK_SECRET } = requireServerEnv("SARVAM_WEBHOOK_SECRET");
    const provided = request.headers.get("x-sarvam-webhook-secret") || bearerToken(request);
    if (!secretMatches(provided, SARVAM_WEBHOOK_SECRET)) {
      return Response.json({ error: "Invalid signature." }, { status: 401 });
    }

    const body: unknown = await request.json().catch(() => null);
    const payload = payloadSchema.parse(body);
    // The relative's words only; the agent's questions are not their news.
    const words =
      typeof payload.transcript === "string"
        ? payload.transcript.trim()
        : payload.transcript
            .filter((turn) => turn.role === "user")
            .map((turn) => turn.content)
            .join("\n")
            .trim();

    const admin = createAdminClient();
    const key = `sarvam:${payload.event_id}`;
    const { error: seen } = await admin
      .from("webhook_events")
      .insert({ event_id: key, provider: "sarvam" });
    if (seen?.code === "23505") return Response.json({ ok: true, duplicate: true });
    if (seen) throw new Error(`Could not record webhook event: ${seen.message}`);

    try {
      const { data: member } = await admin
        .from("family_members")
        .select("id, family_id, preferred_lang")
        .eq("id", payload.member_id)
        .maybeSingle();
      if (!member) return Response.json({ ok: true, ignored: true });

      const { data: interaction, error } = await admin
        .from("interactions")
        .insert({
          family_id: member.family_id,
          member_id: member.id,
          channel: "ai_call",
          direction: "outbound",
          duration_sec: payload.duration_sec,
          source_lang: member.preferred_lang,
          transcript_raw: words || null,
        })
        .select("id, family_id, member_id")
        .single();
      if (error) throw new Error(`Could not save the call: ${error.message}`);

      if (words) {
        const analysis = await analyseTranscript(words, { llmMs: 30_000, prismMs: 45_000 });
        await saveAnalysis(admin, interaction, analysis);
      }
      return Response.json({ ok: true });
    } catch (error) {
      // Forget the event so a retry is processed.
      await admin.from("webhook_events").delete().eq("event_id", key);
      throw error;
    }
  } catch (error) {
    return errorResponse(error);
  }
}
