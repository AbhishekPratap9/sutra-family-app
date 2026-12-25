import { analyseTranscript, saveAnalysis } from "@/lib/analysis";
import {
  assertSameOrigin,
  HttpError,
  parseUuid,
  requireApiUser,
  route,
} from "@/lib/http";
import { enforceRateLimit } from "@/lib/security/rate-limit";

export const maxDuration = 60;

export const POST = route(async (request: Request, context: { params: Promise<{ id: string }> }) => {
  assertSameOrigin(request);
  const { supabase, user } = await requireApiUser();
  const { id } = await context.params;

  const { data: interaction, error } = await supabase
    .from("interactions")
    .select("id, family_id, member_id, transcript_raw, transcript_translated")
    .eq("id", parseUuid(id))
    .maybeSingle();
  if (error) throw new Error(`Could not load the interaction: ${error.message}`);
  if (!interaction) throw new HttpError(404, "Interaction not found.");

  const transcript = (interaction.transcript_raw ?? interaction.transcript_translated)?.trim();
  if (!transcript) throw new HttpError(400, "There are no words to summarise yet.");
  await enforceRateLimit("summarize", user.id);

  // Both limits stay inside the 60 s function budget.
  const analysis = await analyseTranscript(transcript, { llmMs: 30_000, prismMs: 50_000 });
  if (!analysis.summary && !analysis.prism) {
    throw new HttpError(502, "The summary service is unavailable. Please try again.");
  }
  await saveAnalysis(supabase, interaction, analysis);
  return Response.json(analysis);
});
