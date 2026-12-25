"use client";

import { Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/client-api";

export function DemoSeedButton({ autoStart = false }: { autoStart?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      await api("/api/demo/seed", { method: "POST" });
      toast.success("Demo family is ready.");
      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }, [router]);

  useEffect(() => {
    if (!autoStart || started.current) return;
    started.current = true;
    // Deferred so the state updates happen outside the effect body.
    const timer = setTimeout(load, 0);
    return () => {
      clearTimeout(timer);
      started.current = false;
    };
  }, [autoStart, load]);

  return (
    <Button variant="secondary" onClick={load} disabled={busy}>
      <Sparkles aria-hidden />
      {busy ? "Loading demo…" : "Load Demo Family"}
    </Button>
  );
}
