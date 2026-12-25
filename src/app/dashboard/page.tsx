import type { Metadata } from "next";
import Link from "next/link";
import { DemoSeedButton } from "@/components/demo-seed-button";
import { MemberCard } from "@/components/member-card";
import { MemberForm } from "@/components/member-form";
import { PwaInstallPrompt } from "@/components/pwa-install-prompt";
import { Card, CardContent } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { cadenceStatus } from "@/lib/cadence";
import { DEMO_FAMILY_NAME, listFamilyOverview } from "@/lib/family";
import { parseSummary } from "@/lib/intelligence";

export const metadata: Metadata = { title: "My family" };

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ demo?: string }>;
}) {
  const { demo } = await searchParams;
  const { supabase, user } = await requireUser();
  const [{ families, members }, facts, recent] = await Promise.all([
    listFamilyOverview(supabase),
    supabase.from("memory_facts").select("member_id").eq("resolved", false),
    supabase
      .from("interactions")
      .select("member_id, summary_json")
      .not("summary_json", "is", null)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const openFacts = new Map<string, number>();
  for (const fact of facts.data ?? []) {
    openFacts.set(fact.member_id, (openFacts.get(fact.member_id) ?? 0) + 1);
  }
  const starters = new Map<string, string>();
  for (const item of recent.data ?? []) {
    const starter = parseSummary(item.summary_json)?.next_call_starters[0];
    if (starter && !starters.has(item.member_id)) starters.set(item.member_id, starter);
  }

  const relatives = members.filter((member) => member.user_id !== user.id);
  // Most overdue first.
  const ordered = [...relatives].sort(
    (a, b) => cadenceStatus(b).progress - cadenceStatus(a).progress,
  );
  const hasDemo = families.some((family) => family.name === DEMO_FAMILY_NAME);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">My family</h1>
        {hasDemo ? null : <DemoSeedButton autoStart={demo === "1" && families.length === 0} />}
      </div>

      {families.map((family) => {
        const group = ordered.filter((member) => member.family_id === family.id);
        if (group.length === 0) return null;
        return (
          <section key={family.id} className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
                {family.name}
              </h2>
              <Link href={`/dashboard/call/${family.id}`} className="py-2 text-sm font-medium text-primary">
                Group call
              </Link>
            </div>
            {group.map((member) => (
              <MemberCard
                key={member.id}
                member={member}
                starter={starters.get(member.id)}
                openFacts={openFacts.get(member.id) ?? 0}
              />
            ))}
          </section>
        );
      })}

      <PwaInstallPrompt />

      {relatives.length === 0 ? (
        <Card>
          <CardContent>
            <p>Add your first relative below, or load the demo family to look around.</p>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent>
          <details open={relatives.length === 0}>
            <summary className="min-h-(--tap) cursor-pointer py-2 font-semibold">
              Add a relative
            </summary>
            <div className="pt-3">
              <MemberForm families={families} />
            </div>
          </details>
        </CardContent>
      </Card>
    </div>
  );
}
