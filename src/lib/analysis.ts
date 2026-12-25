import "server-only";
import type { PrismFlags, Summary } from "@/lib/intelligence";
import { extractMemory } from "@/lib/sarvam/llm";
import { triage } from "@/lib/sarvam/prism";
import type { ServerSupabase } from "@/lib/supabase/server";
import type { AdminSupabase } from "@/lib/supabase/admin";

export type Analysis = {
  summary: Summary | null;
  /** True when the model reply was unusable and a neutral summary was stored. */
  summaryFallback: boolean;
  prism: PrismFlags | null;
};

/** Runs both models in parallel; neither one failing blocks the other. */
export async function analyseTranscript(
  transcript: string,
  timeouts: { llmMs?: number; prismMs?: number } = {},
): Promise<Analysis> {
  const [memory, flags] = await Promise.allSettled([
    extractMemory(transcript, { timeoutMs: timeouts.llmMs }),
    triage(transcript, { timeoutMs: timeouts.prismMs }),
  ]);
  for (const result of [memory, flags]) {
    if (result.status === "rejected") {
      console.error(result.reason instanceof Error ? result.reason.message : result.reason);
    }
  }
  return {
    summary: memory.status === "fulfilled" ? memory.value.summary : null,
    summaryFallback: memory.status === "fulfilled" && memory.value.fallback,
    prism: flags.status === "fulfilled" ? flags.value : null,
  };
}

/** Replaces this interaction's open facts, so re-running does not duplicate them. */
export async function saveMemoryFacts(
  supabase: ServerSupabase | AdminSupabase,
  interaction: { id: string; family_id: string; member_id: string },
  summary: Summary,
): Promise<void> {
  const { error: deleteError } = await supabase
    .from("memory_facts")
    .delete()
    .eq("source_interaction_id", interaction.id)
    .eq("resolved", false);
  if (deleteError) throw new Error(`Could not refresh memories: ${deleteError.message}`);
  if (summary.memory_facts.length === 0) return;

  const { error } = await supabase.from("memory_facts").insert(
    summary.memory_facts.map((fact) => ({
      family_id: interaction.family_id,
      member_id: interaction.member_id,
      source_interaction_id: interaction.id,
      fact_text: fact.fact_text,
      due_date: fact.due_date,
    })),
  );
  if (error) throw new Error(`Could not save memories: ${error.message}`);
}

/** Writes an analysis onto an existing interaction. */
export async function saveAnalysis(
  supabase: ServerSupabase | AdminSupabase,
  interaction: { id: string; family_id: string; member_id: string },
  analysis: Analysis,
): Promise<void> {
  // A failed or fallback run must not wipe an earlier good result.
  const update = {
    ...(analysis.summary && !analysis.summaryFallback ? { summary_json: analysis.summary } : {}),
    ...(analysis.prism ? { prism_flags: analysis.prism } : {}),
  };
  if (Object.keys(update).length > 0) {
    const { error } = await supabase.from("interactions").update(update).eq("id", interaction.id);
    if (error) throw new Error(`Could not save the summary: ${error.message}`);
  }
  if (analysis.summary && !analysis.summaryFallback) {
    await saveMemoryFacts(supabase, interaction, analysis.summary);
  }
}
