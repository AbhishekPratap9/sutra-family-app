"use client";

import { Play } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/client-api";

/** Fetches a short-lived signed URL only when the listener asks to play. */
export function TimelineAudio({
  interactionId,
  kind,
  label,
}: {
  interactionId: string;
  kind: "original" | "translated";
  label: string;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    setBusy(true);
    try {
      const urls = await api<Record<"original" | "translated", string | null>>(
        `/api/interactions/${interactionId}/audio`,
      );
      const next = urls[kind];
      if (next) setUrl(next);
      else toast.error("That recording is no longer available.");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  if (url) {
    return (
      <div className="w-full">
        <p className="text-xs text-muted-foreground">{label}</p>
        {/* A stale link expires after two minutes: drop it so it can be renewed. */}
        <audio controls autoPlay src={url} className="w-full" onError={() => setUrl(null)} />
      </div>
    );
  }
  return (
    <Button variant="outline" onClick={load} disabled={busy}>
      <Play aria-hidden />
      {label}
    </Button>
  );
}
