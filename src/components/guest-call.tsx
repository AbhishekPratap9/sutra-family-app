"use client";

import "@livekit/components-styles";
import { LiveKitRoom, RoomAudioRenderer, StartAudio } from "@livekit/components-react";
import { Phone, PhoneOff } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { MicToggle, People } from "@/components/voice-call-parts";
import { api, errorMessage } from "@/lib/client-api";

type Credentials = { token: string; serverUrl: string };

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

/** The relative's side of a call: audio only, no account needed. */
export function GuestCall() {
  // The invite travels in the URL fragment, which only the browser can read.
  const invite = useSyncExternalStore(
    subscribe,
    () => window.location.hash.slice(1),
    () => null,
  );
  const [credentials, setCredentials] = useState<Credentials | null>(null);
  const [left, setLeft] = useState(false);
  const [busy, setBusy] = useState(false);

  async function join() {
    setBusy(true);
    try {
      setCredentials(
        await api<Credentials>("/api/calls/join", {
          method: "POST",
          json: { token: invite, consent: true },
        }),
      );
      setLeft(false);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  if (invite === null) return null;
  if (!invite) {
    return <p>This page needs the link from your invite. Open it from the email you received.</p>;
  }

  if (!credentials || left) {
    return (
      <Card>
        <CardContent className="space-y-3">
          {left ? <p role="status">You have left the call.</p> : null}
          <p className="font-semibold">This call is recorded and turned into text.</p>
          <p className="text-sm text-muted-foreground">
            The recording and the words are saved in your family&apos;s private timeline. Only your
            microphone is used, never your camera. If you do not agree, close this page.
          </p>
          <Button size="lg" className="w-full" onClick={join} disabled={busy}>
            <Phone aria-hidden />
            {busy ? "Connecting…" : left ? "Join again" : "I agree, join the call"}
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <LiveKitRoom
      serverUrl={credentials.serverUrl}
      token={credentials.token}
      connect
      audio
      video={false}
      onDisconnected={() => setLeft(true)}
      onError={(error) => toast.error(error.message)}
      onMediaDeviceFailure={() => toast.error("The microphone is unavailable.")}
    >
      <div className="space-y-3">
        <p className="text-sm font-medium text-destructive">● This call is being recorded</p>
        <People />
        <RoomAudioRenderer />
        <StartAudio label="Tap to hear the call" className={buttonVariants({ variant: "secondary" })} />
        <div className="flex flex-wrap justify-center gap-2" data-lk-theme="default">
          <MicToggle />
          <Button variant="destructive" onClick={() => setLeft(true)}>
            <PhoneOff aria-hidden />
            Leave call
          </Button>
        </div>
      </div>
    </LiveKitRoom>
  );
}
