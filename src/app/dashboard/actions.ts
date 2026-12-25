"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";

// Server Actions are public endpoints: each one authenticates for itself.

export async function signOut() {
  const { supabase } = await requireUser();
  await supabase.auth.signOut();
  redirect("/");
}

export async function logContact(memberId: string): Promise<{ error?: string }> {
  const { supabase, user } = await requireUser();
  const id = z.guid().safeParse(memberId);
  if (!id.success) return { error: "Family member not found." };

  const { data: member } = await supabase
    .from("family_members")
    .select("id, family_id")
    .eq("id", id.data)
    .maybeSingle();
  if (!member) return { error: "Family member not found." };

  const { error } = await supabase.from("interactions").insert({
    family_id: member.family_id,
    member_id: member.id,
    created_by: user.id,
    channel: "manual_log",
    direction: "outbound",
  });
  if (error) return { error: "Could not save that. Please try again." };

  await supabase
    .from("family_members")
    .update({ last_contact_at: new Date().toISOString() })
    .eq("id", member.id);
  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/family/${member.id}`);
  return {};
}

export async function setFactResolved(
  factId: string,
  resolved: boolean,
): Promise<{ error?: string }> {
  const { supabase } = await requireUser();
  const parsed = z.object({ factId: z.guid(), resolved: z.boolean() }).safeParse({
    factId,
    resolved,
  });
  if (!parsed.success) return { error: "Memory not found." };

  const { data, error } = await supabase
    .from("memory_facts")
    .update({ resolved: parsed.data.resolved })
    .eq("id", parsed.data.factId)
    .select("member_id");
  if (error || !data[0]) return { error: "Could not update that memory." };

  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/family/${data[0].member_id}`);
  return {};
}
