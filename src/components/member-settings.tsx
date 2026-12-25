"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { MemberForm } from "@/components/member-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { api, errorMessage } from "@/lib/client-api";
import type { FamilyMemberRow } from "@/lib/supabase/database.types";

export function MemberSettings({ member }: { member: FamilyMemberRow }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    try {
      await api(`/api/family/${member.id}`, { method: "DELETE" });
      toast.success(`${member.display_name} removed.`);
      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardContent>
        <details>
          <summary className="min-h-(--tap) cursor-pointer py-2 font-semibold">
            Edit {member.display_name}&apos;s details
          </summary>
          <div className="space-y-6 pt-3">
            <MemberForm key={member.id} member={member} />
            {confirming ? (
              <div role="alertdialog" aria-label="Confirm removal" className="space-y-2">
                <p>
                  Remove {member.display_name}? Their history, memories and recordings are deleted
                  for good.
                </p>
                <div className="flex gap-2">
                  <Button variant="destructive" onClick={remove} disabled={busy}>
                    Yes, remove
                  </Button>
                  <Button variant="outline" onClick={() => setConfirming(false)} disabled={busy}>
                    Keep
                  </Button>
                </div>
              </div>
            ) : (
              <Button variant="outline" onClick={() => setConfirming(true)}>
                <Trash2 aria-hidden />
                Remove from family
              </Button>
            )}
          </div>
        </details>
      </CardContent>
    </Card>
  );
}
