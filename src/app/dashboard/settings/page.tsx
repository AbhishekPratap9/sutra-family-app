import type { Metadata } from "next";
import { MemberForm } from "@/components/member-form";
import { ConsentToggles, PurgeData } from "@/components/privacy-controls";
import { PushToggle } from "@/components/push-toggle";
import { PwaInstallPrompt } from "@/components/pwa-install-prompt";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { listFamilyOverview } from "@/lib/family";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { supabase, user } = await requireUser("/dashboard/settings");
  const { families, members } = await listFamilyOverview(supabase);
  const mine = members.filter((member) => member.user_id === user.id);
  const relatives = members.filter((member) => member.user_id !== user.id);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">Settings</h1>

      <Card>
        <CardHeader>
          <CardTitle>Reminders</CardTitle>
          <p className="text-sm text-muted-foreground">
            A nudge when a call is overdue, never during your quiet hours or theirs.
          </p>
        </CardHeader>
        <CardContent>
          <PushToggle />
        </CardContent>
      </Card>

      <PwaInstallPrompt />

      {mine.map((member) => (
        <Card key={member.id}>
          <CardContent>
            <details>
              <summary className="min-h-(--tap) cursor-pointer py-2 font-semibold">
                My details, language and quiet hours (
                {families.find((family) => family.id === member.family_id)?.name})
              </summary>
              <div className="pt-3">
                <MemberForm member={member} />
              </div>
            </details>
          </CardContent>
        </Card>
      ))}

      {relatives.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Consent</CardTitle>
            <p className="text-sm text-muted-foreground">
              Tick only after asking them. Their language, quiet hours and reminder rhythm are on
              their own page.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            {relatives.map((member) => (
              <ConsentToggles key={member.id} member={member} />
            ))}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Your data</CardTitle>
          <p className="text-sm text-muted-foreground">
            Recordings are removed automatically after 30 days; the written text stays.
          </p>
        </CardHeader>
        <CardContent>
          <PurgeData />
        </CardContent>
      </Card>
    </div>
  );
}
