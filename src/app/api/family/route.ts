import { ensureHomeFamily, listFamilyOverview } from "@/lib/family";
import { assertSameOrigin, HttpError, parseJson, requireApiUser, route } from "@/lib/http";
import { createMemberSchema } from "@/lib/validation/member";

export const GET = route(async () => {
  const { supabase } = await requireApiUser();
  return Response.json(await listFamilyOverview(supabase));
});

export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const { supabase, user } = await requireApiUser();
  const { family_id, ...fields } = await parseJson(request, createMemberSchema);
  const familyId = family_id ?? (await ensureHomeFamily(supabase, user));

  const { data, error } = await supabase
    .from("family_members")
    .insert({ ...fields, family_id: familyId })
    .select("*")
    .single();
  if (error) {
    // RLS rejects inserts into families the caller does not belong to.
    if (error.code === "42501") throw new HttpError(403, "You cannot add to that family.");
    throw new Error(`Could not add member: ${error.message}`);
  }
  return Response.json({ member: data }, { status: 201 });
});
