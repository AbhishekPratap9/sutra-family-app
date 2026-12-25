import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { MemberSettings } from "@/components/member-settings";
import { requireUser } from "@/lib/auth";
import { languageName } from "@/lib/languages";

export const metadata: Metadata = { title: "Family member" };

export default async function MemberPage({ params }: { params: Promise<{ memberId: string }> }) {
  const { memberId } = await params;
  const { supabase } = await requireUser(`/dashboard/family/${memberId}`);
  if (!z.guid().safeParse(memberId).success) notFound();

  const { data: member } = await supabase
    .from("family_members")
    .select("*")
    .eq("id", memberId)
    .maybeSingle();
  if (!member) notFound();

  return (
    <div className="space-y-5">
      <Link href="/dashboard" className="text-sm font-medium text-primary">
        ← My family
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{member.display_name}</h1>
        <p className="text-muted-foreground">
          {member.relation_label} · {languageName(member.preferred_lang)} · {member.timezone}
        </p>
      </div>
      <MemberSettings member={member} />
    </div>
  );
}
