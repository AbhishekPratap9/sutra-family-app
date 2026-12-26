"use client";

import { useRouter } from "next/navigation";
import { MemberForm } from "@/components/member-form";
import type { FamilyRow } from "@/lib/supabase/database.types";

/** The add form, returning to the family list once saved. */
export function AddMember({ families }: { families: FamilyRow[] }) {
  const router = useRouter();
  return <MemberForm families={families} onSaved={() => router.push("/dashboard")} />;
}
