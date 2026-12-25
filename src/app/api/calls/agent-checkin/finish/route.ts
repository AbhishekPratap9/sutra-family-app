import { z } from "zod";
import { analyseTranscript, saveAnalysis } from "@/lib/analysis";
import { historySchema } from "@/lib/checkin";
import { getMemberOr404 } from "@/lib/family";
import { assertSameOrigin, HttpError, parseJson, requireApiUser, route } from "@/lib/http";
import { enforceRateLimit } from "@/lib/security/rate-limit";

export const maxDuration = 60;

const schema = z.object({ memberId: z.guid(), history: historySchema });

/**
 * Saves a sandbox check-in. It does not reset the call reminder: talking to an
 * assistant is not the same as hearing from family.
 */
export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const { supabase, user } = await requireApiUser();
  const { memberId, history } = await parseJson(request, schema);
  const member = await getMemberOr404(supabase, memberId);

  // Only the relative's own words are analysed, not the assistant's questions.
  const words = history
    .filter((turn) => turn.role === "relative")
    .map((turn) => turn.text)
    .join("\n");
  if (!words) throw new HttpError(400, "Nothing was said yet.");
  await enforceRateLimit("summarize", user.id);

  const { data: interaction, error } = await supabase
    .from("interactions")
    .insert({
      family_id: member.family_id,
      member_id: member.id,
      created_by: user.id,
      channel: "ai_call",
      direction: "inbound",
      source_lang: member.preferred_lang,
      transcript_raw: words,
    })
    .select("id, family_id, member_id")
    .single();
  if (error) throw new Error(`Could not save the check-in: ${error.message}`);

  const analysis = await analyseTranscript(words, { llmMs: 30_000, prismMs: 50_000 });
  await saveAnalysis(supabase, interaction, analysis);
  return Response.json({ interactionId: interaction.id }, { status: 201 });
});
