import type { Metadata } from "next";
import { CheckinSession } from "@/components/checkin-session";
import { Card, CardContent } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { getServerEnv } from "@/lib/env";

export const metadata: Metadata = { title: "Check-in" };

export default async function CheckinPage({
  searchParams,
}: {
  searchParams: Promise<{ member?: string }>;
}) {
  const { member } = await searchParams;
  const { supabase, user } = await requireUser("/dashboard/checkin");
  const { data } = await supabase
    .from("family_members")
    .select("id, display_name, user_id")
    .order("created_at", { ascending: true });
  const relatives = (data ?? [])
    .filter((row) => row.user_id !== user.id)
    .map((row) => ({ id: row.id, name: row.display_name }));

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">AI check-in</h1>
      <p className="text-muted-foreground">
        A short spoken chat with an AI assistant, in their language, about the things you want to
        follow up. It does not replace your own call.
      </p>
      {relatives.length === 0 ? (
        <Card>
          <CardContent>Add a relative first.</CardContent>
        </Card>
      ) : (
        <CheckinSession
          members={relatives}
          initialMemberId={relatives.find((r) => r.id === member)?.id}
          phoneEnabled={getServerEnv().ENABLE_PSTN_VOICE_AGENTS === "true"}
        />
      )}
    </div>
  );
}
