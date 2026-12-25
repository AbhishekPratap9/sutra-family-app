import { createFamily, DEMO_FAMILY_NAME } from "@/lib/family";
import { assertSameOrigin, requireApiUser, route } from "@/lib/http";
import { DEMO_RELATIVES } from "@/lib/demo";

const DAY_MS = 86_400_000;

export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const { supabase, user } = await requireApiUser();

  const { data: existing, error: existingError } = await supabase
    .from("families")
    .select("id")
    .eq("created_by", user.id)
    .eq("name", DEMO_FAMILY_NAME)
    .limit(1);
  if (existingError) throw new Error(`Could not check demo data: ${existingError.message}`);
  if (existing[0]) return Response.json({ familyId: existing[0].id, created: false });

  const familyId = await createFamily(supabase, user, DEMO_FAMILY_NAME);
  const now = Date.now();
  const daysAgo = (days: number) => new Date(now - days * DAY_MS).toISOString();

  for (const { sample, ...relative } of DEMO_RELATIVES) {
    const { data: member, error } = await supabase
      .from("family_members")
      .insert({
        ...relative,
        family_id: familyId,
        last_contact_at: daysAgo(sample.daysSinceContact),
      })
      .select("id")
      .single();
    if (error) throw new Error(`Could not seed relative: ${error.message}`);

    const { data: interaction, error: interactionError } = await supabase
      .from("interactions")
      .insert({
        family_id: familyId,
        member_id: member.id,
        created_by: user.id,
        channel: "manual_log",
        direction: "outbound",
        created_at: daysAgo(sample.daysSinceContact),
        source_lang: relative.preferred_lang,
        transcript_raw: sample.transcript,
        summary_json: sample.summary,
        prism_flags: sample.prism,
      })
      .select("id")
      .single();
    if (interactionError) throw new Error(`Could not seed history: ${interactionError.message}`);

    const { error: factsError } = await supabase.from("memory_facts").insert(
      sample.summary.memory_facts.map((fact) => ({
        family_id: familyId,
        member_id: member.id,
        source_interaction_id: interaction.id,
        fact_text: fact.fact_text,
        due_date: fact.due_date,
      })),
    );
    if (factsError) throw new Error(`Could not seed memories: ${factsError.message}`);
  }

  return Response.json({ familyId, created: true }, { status: 201 });
});
