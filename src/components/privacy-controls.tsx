"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, errorMessage } from "@/lib/client-api";
import type { FamilyMemberRow } from "@/lib/supabase/database.types";

export function ConsentToggles({ member }: { member: FamilyMemberRow }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function set(field: "ai_call_consent" | "voice_clone_consent", value: boolean) {
    setBusy(true);
    try {
      await api(`/api/family/${member.id}`, { method: "PATCH", json: { [field]: value } });
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const row = (
    field: "ai_call_consent" | "voice_clone_consent",
    at: string | null,
    label: string,
  ) => (
    <label className="flex min-h-(--tap) items-center gap-3">
      <input
        type="checkbox"
        className="size-6 shrink-0 accent-primary"
        checked={at !== null}
        disabled={busy}
        onChange={(event) => void set(field, event.target.checked)}
      />
      <span>
        {label}
        {at ? (
          <span className="block text-xs text-muted-foreground">Recorded {at.slice(0, 10)}</span>
        ) : null}
      </span>
    </label>
  );

  return (
    <fieldset>
      <legend className="font-medium">{member.display_name}</legend>
      {row(
        "ai_call_consent",
        member.ai_call_consent_at,
        "They have agreed to receive AI phone check-ins",
      )}
      {row(
        "voice_clone_consent",
        member.voice_clone_consent_at,
        "They have agreed to voice cloning (not used by any feature yet)",
      )}
    </fieldset>
  );
}

export function PurgeData() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  async function purge() {
    setBusy(true);
    try {
      await api("/api/account/purge", { method: "POST", json: { confirm: "DELETE" } });
      toast.success("Your family data has been deleted.");
      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
      setText("");
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm">
        Permanently deletes every family you created: relatives, recordings, transcripts, memories
        and reminders. It cannot be undone. Your sign-in account is kept.
      </p>
      <div>
        <Label htmlFor="purge-confirm">Type DELETE to confirm</Label>
        <Input
          id="purge-confirm"
          value={text}
          autoComplete="off"
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      <Button variant="destructive" onClick={purge} disabled={busy || text !== "DELETE"}>
        <Trash2 aria-hidden />
        {busy ? "Deleting…" : "Delete all family data"}
      </Button>
    </div>
  );
}
