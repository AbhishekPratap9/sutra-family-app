import { Phone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { MemberSettings } from "@/components/member-settings";
import { MemoryCard } from "@/components/memory-card";
import { Timeline } from "@/components/timeline";
import { buttonVariants } from "@/components/ui/button";
import { VoiceLetterRecorder } from "@/components/voice-letter-recorder";
import { requireUser } from "@/lib/auth";
import { flagBadges } from "@/lib/flags";
import { parsePrismFlags, parseSummary } from "@/lib/intelligence";
import { languageName } from "@/lib/languages";

export const metadata: Metadata = { title: "Family member" };

export default async function MemberPage({ params }: { params: Promise<{ memberId: string }> }) {
  const { memberId } = await params;
  const { supabase, user } = await requireUser(`/dashboard/family/${memberId}`);
  if (!z.guid().safeParse(memberId).success) notFound();

  const [{ data: member }, { data: interactions }, { data: facts }] = await Promise.all([
    supabase.from("family_members").select("*").eq("id", memberId).maybeSingle(),
    supabase
      .from("interactions")
      .select("*")
      .eq("member_id", memberId)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("memory_facts")
      .select("*")
      .eq("member_id", memberId)
      .order("created_at", { ascending: false })
      .limit(40),
  ]);
  if (!member) notFound();

  const latestSummary = (interactions ?? [])
    .map((item) => parseSummary(item.summary_json))
    .find(Boolean);
  const latestFlags = (interactions ?? [])
    .map((item) => parsePrismFlags(item.prism_flags))
    .find(Boolean);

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

      {member.phone_e164 || member.email || member.address ? (
        <dl className="space-y-2 rounded-md bg-muted p-3 text-sm">
          {member.phone_e164 ? (
            <div>
              <dt className="font-medium">Phone</dt>
              <dd>
                <a className="text-primary underline" href={`tel:${member.phone_e164}`}>
                  {member.phone_e164}
                </a>
              </dd>
            </div>
          ) : null}
          {member.email ? (
            <div>
              <dt className="font-medium">Email</dt>
              <dd className="break-all">
                <a className="text-primary underline" href={`mailto:${member.email}`}>
                  {member.email}
                </a>
              </dd>
            </div>
          ) : null}
          {member.address ? (
            <div>
              <dt className="font-medium">Address</dt>
              <dd className="whitespace-pre-line">{member.address}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      {member.user_id === user.id ? null : (
        <>
          <Link className={buttonVariants({ size: "lg" })} href={`/dashboard/call/${member.id}`}>
            <Phone aria-hidden />
            Call {member.display_name}
          </Link>
          <VoiceLetterRecorder
            memberId={member.id}
            memberName={member.display_name}
            language={member.preferred_lang}
          />
        </>
      )}

      <MemoryCard
        topics={latestSummary?.topics ?? []}
        starters={latestSummary?.next_call_starters ?? []}
        badges={latestFlags ? flagBadges(latestFlags) : []}
        facts={facts ?? []}
      />

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Timeline</h2>
        <Timeline interactions={interactions ?? []} timeZone={member.timezone} />
      </section>

      <MemberSettings member={member} />
    </div>
  );
}
