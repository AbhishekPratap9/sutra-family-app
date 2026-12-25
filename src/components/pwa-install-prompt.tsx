"use client";

import { Download, Share } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type InstallEvent = Event & { prompt: () => Promise<void> };

const subscribe = () => () => {};

function isIosNotInstalled(): boolean {
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    // iPadOS identifies itself as a Mac.
    (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return ios && !standalone;
}

/** Registers the service worker and shows the right install instructions. */
export function PwaInstallPrompt() {
  const ios = useSyncExternalStore(subscribe, isIosNotInstalled, () => false);
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    const capture = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", capture);
    return () => window.removeEventListener("beforeinstallprompt", capture);
  }, []);

  if (!ios && !installEvent) return null;

  return (
    <Card>
      <CardContent className="space-y-2 text-sm">
        <p className="font-semibold">Keep Sutra on your home screen</p>
        {installEvent ? (
          <Button
            onClick={async () => {
              await installEvent.prompt();
              setInstallEvent(null);
            }}
          >
            <Download aria-hidden />
            Install app
          </Button>
        ) : (
          <p>
            Tap <Share className="inline size-4" aria-label="the Share button" /> Share, then
            <strong> Add to Home Screen</strong>. On iPhone, reminders only work from there.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
