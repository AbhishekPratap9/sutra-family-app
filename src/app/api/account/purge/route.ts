import { z } from "zod";
import { assertSameOrigin, parseJson, requireApiUser, route } from "@/lib/http";
import { AUDIO_BUCKET, removeAudio } from "@/lib/storage";
import type { ServerSupabase } from "@/lib/supabase/server";

export const maxDuration = 60;

/** Every object in a family's folder, including any no row points to. */
async function listFamilyAudio(supabase: ServerSupabase, familyId: string): Promise<string[]> {
  const paths: string[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await supabase.storage
      .from(AUDIO_BUCKET)
      .list(familyId, { limit: 100, offset });
    if (error) throw new Error(`Could not list audio: ${error.message}`);
    paths.push(...data.map((file) => `${familyId}/${file.name}`));
    if (data.length < 100) return paths;
  }
}

/** Deletes all audio and records of the families this user created. */
export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const { supabase, user } = await requireApiUser();
  await parseJson(request, z.object({ confirm: z.literal("DELETE") }));

  const { data: families, error } = await supabase
    .from("families")
    .select("id")
    .eq("created_by", user.id);
  if (error) throw new Error(`Could not load families: ${error.message}`);

  // Audio first: storage policies need the family to still exist.
  let audioFiles = 0;
  for (const family of families) {
    const paths = await listFamilyAudio(supabase, family.id);
    await removeAudio(supabase, paths);
    audioFiles += paths.length;
  }

  // Members, interactions, memories and nudges cascade.
  const { error: familyError } = await supabase
    .from("families")
    .delete()
    .eq("created_by", user.id);
  if (familyError) throw new Error(`Could not delete families: ${familyError.message}`);

  const { error: pushError } = await supabase
    .from("push_subscriptions")
    .delete()
    .eq("user_id", user.id);
  if (pushError) throw new Error(`Could not delete subscriptions: ${pushError.message}`);

  return Response.json({ ok: true, families: families.length, audioFiles });
});
