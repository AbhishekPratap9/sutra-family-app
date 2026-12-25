"use client";

import { Eye } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Larger touch targets and high contrast. The cookie lets the server render it. */
export function ElderModeToggle({ initial }: { initial: boolean }) {
  const [enabled, setEnabled] = useState(initial);

  function toggle() {
    const next = !enabled;
    setEnabled(next);
    if (next) document.documentElement.dataset.elder = "true";
    else delete document.documentElement.dataset.elder;
    document.cookie = `sutra_elder=${next ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
  }

  return (
    <Button variant="outline" onClick={toggle} aria-pressed={enabled}>
      <Eye aria-hidden />
      {enabled ? "Elder mode on" : "Elder mode"}
    </Button>
  );
}
