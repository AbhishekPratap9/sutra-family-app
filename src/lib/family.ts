import "server-only";
import { randomUUID } from "node:crypto";
import { HttpError } from "@/lib/http";
import type { FamilyMemberRow, FamilyRow } from "@/lib/supabase/database.types";
import type { ServerSupabase } from "@/lib/supabase/server";

export const DEMO_FAMILY_NAME = "Demo Family";

/**
 * Creates a family plus the creator's own member row.
 *
 * The id is generated here and the insert does not ask for the row back:
 * `families_select` calls a STABLE function that cannot see a row written by the
 * same statement, so `insert ... returning` would be rejected by RLS.
 */
export async function createFamily(
  supabase: ServerSupabase,
  user: { id: string; email: string | null },
  name: string,
): Promise<string> {
  const familyId = randomUUID();
  const { error } = await supabase
    .from("families")
    .insert({ id: familyId, name, created_by: user.id });
  if (error) throw new Error(`Could not create family: ${error.message}`);

  const selfName = user.email?.split("@")[0]?.slice(0, 80) || "Me";
  const { error: memberError } = await supabase.from("family_members").insert({
    family_id: familyId,
    user_id: user.id,
    display_name: selfName,
    relation_label: "Me",
    role: "admin",
  });
  if (memberError) throw new Error(`Could not add you to the family: ${memberError.message}`);
  return familyId;
}

/** The family new relatives are added to when none is specified. */
export async function ensureHomeFamily(
  supabase: ServerSupabase,
  user: { id: string; email: string | null },
): Promise<string> {
  const { data, error } = await supabase
    .from("families")
    .select("id")
    .eq("created_by", user.id)
    .neq("name", DEMO_FAMILY_NAME)
    .order("created_at", { ascending: true })
    .limit(1);
  if (error) throw new Error(`Could not load families: ${error.message}`);
  return data[0]?.id ?? createFamily(supabase, user, "My Family");
}

export async function listFamilyOverview(
  supabase: ServerSupabase,
): Promise<{ families: FamilyRow[]; members: FamilyMemberRow[] }> {
  const [families, members] = await Promise.all([
    supabase.from("families").select("*").order("created_at", { ascending: true }),
    supabase.from("family_members").select("*").order("created_at", { ascending: true }),
  ]);
  if (families.error) throw new Error(`Could not load families: ${families.error.message}`);
  if (members.error) throw new Error(`Could not load members: ${members.error.message}`);
  return { families: families.data, members: members.data };
}

/**
 * Loads a member through the caller's RLS-scoped client, so a member of another
 * family is indistinguishable from one that does not exist.
 */
export async function getMemberOr404(
  supabase: ServerSupabase,
  memberId: string,
): Promise<FamilyMemberRow> {
  const { data, error } = await supabase
    .from("family_members")
    .select("*")
    .eq("id", memberId)
    .maybeSingle();
  if (error) throw new Error(`Could not load member: ${error.message}`);
  if (!data) throw new HttpError(404, "Family member not found.");
  return data;
}
