import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { MemberSettings } from "@/components/member-settings";
import { Timeline } from "@/components/timeline";
import { VoiceLetterRecorder } from "@/components/voice-letter-recorder";
import { requireUser } from "@/lib/auth";
import { languageName } from "@/lib/languages";

export const metadata: Metadata = { title: "Family member" };

export default async function MemberPage({ params }: { params: Promise<{ memberId: string }> }) {
  const { memberId } = await params;
  const { supabase, user } = await requireUser(`/dashboard/family/${memberId}`);
  if (!z.guid().safeParse(memberId).success) notFound();

  const [{ data: member }, { data: interactions }] = await Promise.all([
    supabase.from("family_members").select("*").eq("id", memberId).maybeSingle(),
    supabase
      .from("interactions")
      .select("*")
      .eq("member_id", memberId)
      .order("created_at", { ascending: false })
      .limit(30),
  ]);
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

      {member.user_id === user.id ? null : (
        <VoiceLetterRecorder
          memberId={member.id}
          memberName={member.display_name}
          language={member.preferred_lang}
        />
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Timeline</h2>
        <Timeline interactions={interactions ?? []} timeZone={member.timezone} />
      </section>

      <MemberSettings member={member} />
    </div>
  );
}
