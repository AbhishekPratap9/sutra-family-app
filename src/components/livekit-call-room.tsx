"use client";

import "@livekit/components-styles";
import {
  GridLayout,
  LiveKitRoom,
  ParticipantTile,
  RoomAudioRenderer,
  StartAudio,
  TrackToggle,
  useConnectionQualityIndicator,
  useConnectionState,
  useDataChannel,
  useLocalParticipant,
  useRemoteParticipants,
  useRoomContext,
  useTracks,
} from "@livekit/components-react";
import { ConnectionState, Track } from "livekit-client";
import { Captions, PhoneOff, Video } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { logCall } from "@/app/dashboard/call/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRecorder } from "@/hooks/use-recorder";
import { api, errorMessage } from "@/lib/client-api";

type Caption = { id: string; speaker: string; text: string; original?: string };
type Ended = { roomSid: string; durationSec: number; hadCompany: boolean };
type Credentials = { token: string; serverUrl: string };

const CAPTION_TOPIC = "captions";

const formatDuration = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

function parseCaption(payload: Uint8Array): Caption | null {
  try {
    const value = JSON.parse(new TextDecoder().decode(payload)) as Partial<Caption>;
    if (typeof value.text !== "string" || typeof value.speaker !== "string") return null;
    return {
      id: crypto.randomUUID(),
      speaker: value.speaker.slice(0, 80),
      text: value.text.slice(0, 1000),
      original: typeof value.original === "string" ? value.original.slice(0, 1000) : undefined,
    };
  } catch {
    return null;
  }
}

function Stage({
  roomId,
  captions,
  onCaption,
  onHangUp,
}: {
  roomId: string;
  captions: Caption[];
  onCaption: (caption: Caption) => void;
  onHangUp: (ended: Ended) => void;
}) {
  const room = useRoomContext();
  const state = useConnectionState();
  const remotes = useRemoteParticipants();
  const { localParticipant } = useLocalParticipant();
  const { quality } = useConnectionQualityIndicator({ participant: localParticipant });
  const tracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }]);
  const [seconds, setSeconds] = useState(0);
  const startedAt = useRef<number | null>(null);
  const companySince = useRef<number | null>(null);

  const { send } = useDataChannel(CAPTION_TOPIC, (message) => {
    const caption = parseCaption(message.payload);
    if (caption) onCaption(caption);
  });

  useEffect(() => {
    if (state !== ConnectionState.Connected) return;
    startedAt.current ??= Date.now();
    const timer = setInterval(
      () => setSeconds(Math.floor((Date.now() - startedAt.current!) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [state]);

  useEffect(() => {
    if (remotes.length > 0) companySince.current ??= Date.now();
  }, [remotes.length]);

  // Turn-based captioned reply over REST.
  const recorder = useRecorder();
  const [captioning, setCaptioning] = useState(false);
  const { recording, reset } = recorder;

  useEffect(() => {
    if (!recording) return;
    const timer = setTimeout(async () => {
      setCaptioning(true);
      const form = new FormData();
      form.append("roomId", roomId);
      form.append("file", recording.blob, "caption");
      try {
        const result = await api<{ original: string; translated: string | null }>("/api/captions", {
          method: "POST",
          body: form,
        });
        const caption = {
          speaker: localParticipant.name || "Me",
          text: result.translated ?? result.original,
          original: result.translated ? result.original : undefined,
        };
        onCaption({ id: crypto.randomUUID(), ...caption });
        await send(new TextEncoder().encode(JSON.stringify(caption)), { reliable: true });
      } catch (error) {
        toast.error(errorMessage(error));
      } finally {
        setCaptioning(false);
        reset();
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [recording, reset, roomId, localParticipant, onCaption, send]);

  async function hangUp() {
    const since = companySince.current ?? startedAt.current ?? Date.now();
    const roomSid = await room.getSid().catch(() => `local-${crypto.randomUUID()}`);
    onHangUp({
      roomSid,
      durationSec: startedAt.current ? Math.round((Date.now() - since) / 1000) : 0,
      hadCompany: companySince.current !== null,
    });
    await room.disconnect();
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-sm">
        <span role="status">
          {state === ConnectionState.Connected
            ? remotes.length === 0
              ? "Waiting for someone to join…"
              : `${remotes.length + 1} on the call`
            : "Connecting…"}
        </span>
        <span className="tabular-nums" role="timer">
          {formatDuration(seconds)} · Network: {quality}
        </span>
      </div>

      <div className="h-[55dvh] overflow-hidden rounded-lg" data-lk-theme="default">
        <GridLayout tracks={tracks}>
          <ParticipantTile />
        </GridLayout>
      </div>
      <RoomAudioRenderer />
      <StartAudio label="Tap to hear the call" className={buttonVariants({ variant: "secondary" })} />

      {captions.length > 0 ? (
        <div className="space-y-1 rounded-md bg-muted p-3" aria-live="polite">
          {captions.slice(-3).map((caption) => (
            <p key={caption.id}>
              <span className="font-medium">{caption.speaker}: </span>
              {caption.text}
              {caption.original ? (
                <span className="block text-xs text-muted-foreground">{caption.original}</span>
              ) : null}
            </p>
          ))}
        </div>
      ) : null}

      <div className="flex flex-wrap justify-center gap-2" data-lk-theme="default">
        <TrackToggle source={Track.Source.Microphone} className="lk-button min-h-(--tap)">
          Mic
        </TrackToggle>
        <TrackToggle source={Track.Source.Camera} className="lk-button min-h-(--tap)">
          Camera
        </TrackToggle>
        <Button
          variant="secondary"
          disabled={captioning}
          onClick={() => (recorder.isRecording ? recorder.stop() : void recorder.start())}
          aria-pressed={recorder.isRecording}
        >
          <Captions aria-hidden />
          {recorder.isRecording
            ? `Stop (${recorder.secondsLeft}s)`
            : captioning
              ? "Captioning…"
              : "Caption my reply"}
        </Button>
        <Button variant="destructive" onClick={hangUp}>
          <PhoneOff aria-hidden />
          End call
        </Button>
      </div>
      {recorder.error ? (
        <p role="alert" className="text-sm text-destructive">
          {recorder.error}
        </p>
      ) : null}
    </div>
  );
}

function LogForm({
  roomId,
  ended,
  people,
  captions,
  oneToOne,
}: {
  roomId: string;
  ended: Ended;
  people: { id: string; name: string }[];
  captions: Caption[];
  oneToOne: boolean;
}) {
  const [notes, setNotes] = useState("");
  const [spoke, setSpoke] = useState(ended.hadCompany);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    const transcript = [
      notes.trim(),
      ...captions.map((c) => `${c.speaker}: ${c.original ?? c.text}`),
    ]
      .filter(Boolean)
      .join("\n")
      .slice(0, 6000);
    const result = await logCall({
      roomId,
      roomSid: ended.roomSid,
      durationSec: Math.min(14_400, ended.durationSec),
      spoke,
      notes: transcript,
      memberIds: selected,
    });
    if (result.error || !result.interactionIds) {
      toast.error(result.error ?? "Could not save that call.");
      setBusy(false);
      return;
    }
    let message = "Call logged.";
    if (transcript) {
      try {
        for (const id of result.interactionIds) {
          await api(`/api/interactions/${id}/summarize`, { method: "POST" });
        }
        message = "Call logged and memories saved.";
      } catch (error) {
        message = `Call logged. Summary skipped: ${errorMessage(error)}`;
      }
    }
    setSaved(message);
    setBusy(false);
  }

  if (saved) {
    return (
      <Card>
        <CardContent className="space-y-3">
          <p role="status">{saved}</p>
          <Link
            className={buttonVariants()}
            href={oneToOne ? `/dashboard/family/${roomId}` : "/dashboard"}
          >
            Done
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="space-y-3">
        <p className="font-semibold">Call ended · {formatDuration(ended.durationSec)}</p>
        {oneToOne ? null : (
          <fieldset>
            <legend className="text-sm font-medium">Who was on the call?</legend>
            {people.map((person) => (
              <label key={person.id} className="flex min-h-(--tap) items-center gap-3">
                <input
                  type="checkbox"
                  className="size-6 accent-primary"
                  checked={selected.includes(person.id)}
                  onChange={(event) =>
                    setSelected((current) =>
                      event.target.checked
                        ? [...current, person.id]
                        : current.filter((id) => id !== person.id),
                    )
                  }
                />
                {person.name}
              </label>
            ))}
          </fieldset>
        )}
        <label className="flex min-h-(--tap) items-center gap-3">
          <input
            type="checkbox"
            className="size-6 accent-primary"
            checked={spoke}
            onChange={(event) => setSpoke(event.target.checked)}
          />
          We actually spoke (resets the reminder)
        </label>
        <div>
          <Label htmlFor="call-notes">Anything to remember? (optional)</Label>
          <Textarea
            id="call-notes"
            value={notes}
            maxLength={4000}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Knee check-up on Friday, wants the Pongal photos…"
          />
        </div>
        <Button size="lg" className="w-full" onClick={save} disabled={busy}>
          {busy ? "Saving…" : "End Call & Log Memory"}
        </Button>
      </CardContent>
    </Card>
  );
}

export function LivekitCallRoom({
  roomId,
  oneToOne,
  people,
}: {
  roomId: string;
  oneToOne: boolean;
  people: { id: string; name: string }[];
}) {
  const [credentials, setCredentials] = useState<Credentials | null>(null);
  const [ended, setEnded] = useState<Ended | null>(null);
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [busy, setBusy] = useState(false);

  const addCaption = useCallback(
    (caption: Caption) => setCaptions((current) => [...current.slice(-99), caption]),
    [],
  );

  async function join() {
    setBusy(true);
    try {
      setCredentials(await api<Credentials>("/api/livekit/token", { method: "POST", json: { roomId } }));
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  if (ended) {
    return (
      <LogForm
        roomId={roomId}
        ended={ended}
        people={people}
        captions={captions}
        oneToOne={oneToOne}
      />
    );
  }

  if (!credentials) {
    return (
      <Card>
        <CardContent className="space-y-3">
          <p>Your browser will ask to use the camera and microphone.</p>
          <Button size="lg" className="w-full" onClick={join} disabled={busy}>
            <Video aria-hidden />
            {busy ? "Connecting…" : "Join call"}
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
      video
      onError={(error) => toast.error(error.message)}
      onMediaDeviceFailure={() => toast.error("Camera or microphone is unavailable.")}
    >
      <Stage roomId={roomId} captions={captions} onCaption={addCaption} onHangUp={setEnded} />
    </LiveKitRoom>
  );
}
