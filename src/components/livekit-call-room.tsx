"use client";

import "@livekit/components-styles";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  StartAudio,
  useConnectionQualityIndicator,
  useConnectionState,
  useDataChannel,
  useLocalParticipant,
  useRemoteParticipants,
  useRoomContext,
  useTracks,
} from "@livekit/components-react";
import { ConnectionState, Track } from "livekit-client";
import { Captions, Phone, PhoneOff } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { attachRecording, logCall } from "@/app/dashboard/call/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MicToggle, People } from "@/components/voice-call-parts";
import { useRecorder } from "@/hooks/use-recorder";
import { CallRecorder, type Segment } from "@/lib/call-recorder";
import { api, errorMessage } from "@/lib/client-api";
import { createClient } from "@/lib/supabase/client";

type Caption = { id: string; speaker: string; text: string; original?: string };
type Ended = {
  roomSid: string;
  durationSec: number;
  hadCompany: boolean;
  heard: boolean;
  audio: Blob | null;
};
type Invite = {
  sent: boolean;
  reason: "no_email" | "not_configured" | "failed" | null;
  link: string;
  email: string | null;
  subject: string;
  text: string;
};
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
  onSegment,
  onHangUp,
}: {
  roomId: string;
  captions: Caption[];
  onCaption: (caption: Caption) => void;
  onSegment: (segment: Segment) => void;
  onHangUp: (ended: Ended) => void;
}) {
  const room = useRoomContext();
  const state = useConnectionState();
  const remotes = useRemoteParticipants();
  const { localParticipant } = useLocalParticipant();
  const { quality } = useConnectionQualityIndicator({ participant: localParticipant });
  const tracks = useTracks([Track.Source.Microphone]);
  const [seconds, setSeconds] = useState(0);
  const startedAt = useRef<number | null>(null);
  const companySince = useRef<number | null>(null);
  const roomSid = useRef<string | null>(null);
  const recording = useRef<CallRecorder | null>(null);
  const ending = useRef(false);

  const { send } = useDataChannel(CAPTION_TOPIC, (message) => {
    const caption = parseCaption(message.payload);
    if (caption) onCaption(caption);
  });

  useEffect(() => {
    if (state !== ConnectionState.Connected) return;
    startedAt.current ??= Date.now();
    void room
      .getSid()
      .then((sid) => (roomSid.current = sid))
      .catch(() => {});
    const timer = setInterval(
      () => setSeconds(Math.floor((Date.now() - startedAt.current!) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [state, room]);

  useEffect(() => {
    if (remotes.length > 0) companySince.current ??= Date.now();
  }, [remotes.length]);

  // Recording starts as soon as the call connects, and follows who is there.
  useEffect(() => {
    if (ending.current) return;
    if (state !== ConnectionState.Connected && !recording.current) return;
    recording.current ??= new CallRecorder(onSegment);
    recording.current.sync(
      tracks.flatMap(({ participant, publication }) => {
        const track = publication.track?.mediaStreamTrack;
        return track ? [{ speaker: participant.name || "Family", track }] : [];
      }),
    );
  }, [tracks, state, onSegment]);

  // Release the recorder if the page is left without ending the call.
  useEffect(() => () => void recording.current?.stop(), []);

  const hangUp = useCallback(async () => {
    if (ending.current) return;
    ending.current = true;
    const since = companySince.current ?? startedAt.current ?? Date.now();
    const durationSec = startedAt.current ? Math.round((Date.now() - since) / 1000) : 0;
    const audio = (await recording.current?.stop()) ?? null;
    onHangUp({
      roomSid: roomSid.current ?? `local-${crypto.randomUUID()}`,
      durationSec,
      hadCompany: companySince.current !== null,
      heard: recording.current?.heard ?? false,
      audio,
    });
    await room.disconnect();
  }, [onHangUp, room]);

  // A dropped connection ends the call too, so what was recorded is kept.
  useEffect(() => {
    if (state === ConnectionState.Disconnected && startedAt.current !== null) void hangUp();
  }, [state, hangUp]);

  // Turn-based captioned reply over REST.
  const recorder = useRecorder();
  const [captioning, setCaptioning] = useState(false);
  const { recording: reply, reset } = recorder;

  useEffect(() => {
    if (!reply) return;
    const timer = setTimeout(async () => {
      setCaptioning(true);
      const form = new FormData();
      form.append("roomId", roomId);
      form.append("file", reply.blob, "caption");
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
  }, [reply, reset, roomId, localParticipant, onCaption, send]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium text-destructive">
          {remotes.length > 0 ? "● Recording" : "● Recording · they have not joined"}
        </span>
        <span className="tabular-nums" role="timer">
          {formatDuration(seconds)} · Network: {quality}
        </span>
      </div>

      <People />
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
        <MicToggle />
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
  familyId,
  ended,
  people,
  transcript,
  oneToOne,
}: {
  roomId: string;
  familyId: string;
  ended: Ended;
  people: { id: string; name: string }[];
  transcript: () => Promise<{ text: string; missed: number }>;
  oneToOne: boolean;
}) {
  // A one-to-one call with anything on it is saved without being asked.
  const automatic = oneToOne && (ended.hadCompany || ended.heard);
  const [notes, setNotes] = useState("");
  const [spoke, setSpoke] = useState(ended.hadCompany);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(automatic);
  const [saved, setSaved] = useState<{ message: string; text: string } | null>(null);
  const started = useRef(false);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!saved) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saved]);

  /** Uploads straight to private storage; the file can be larger than a function accepts. */
  async function keepRecording(interactionId: string, audio: Blob) {
    const type = audio.type.split(";")[0] || "audio/webm";
    const ext = type === "audio/mp4" ? "m4a" : type === "audio/ogg" ? "ogg" : "webm";
    const { error } = await createClient()
      .storage.from("voice-audio")
      .upload(`${familyId}/${interactionId}-call.${ext}`, audio, { contentType: type });
    // A retry finds the file already there.
    if (error && !/exists/i.test(error.message)) throw new Error("The recording could not be uploaded.");
    const result = await attachRecording({ interactionId, ext });
    if (result.error) throw new Error(result.error);
  }

  async function save() {
    setBusy(true);
    try {
      const { text: spoken, missed } = await transcript();
      const text = [notes.trim(), spoken].filter(Boolean).join("\n").slice(0, 60_000);
      const result = await logCall({
        roomId,
        roomSid: ended.roomSid,
        durationSec: Math.min(14_400, ended.durationSec),
        spoke,
        notes: text,
        memberIds: selected,
      });
      if (result.error || !result.interactionIds) {
        throw new Error(result.error ?? "Could not save that call.");
      }

      const problems: string[] = [];
      if (missed > 0) problems.push("Some parts could not be turned into text.");
      for (const id of result.interactionIds) {
        if (ended.audio && ended.audio.size > 0) {
          await keepRecording(id, ended.audio).catch((error) => problems.push(errorMessage(error)));
        }
        if (text) {
          await api(`/api/interactions/${id}/summarize`, { method: "POST" }).catch((error) =>
            problems.push(`Summary skipped: ${errorMessage(error)}`),
          );
        }
      }
      setSaved({ message: ["Call logged.", ...problems].join(" "), text });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const saveOnce = useEffectEvent(() => {
    if (!automatic || started.current) return;
    started.current = true;
    void save();
  });
  useEffect(() => saveOnce(), []);

  if (saved) {
    return (
      <Card>
        <CardContent className="space-y-3">
          <p role="status">{saved.message}</p>
          {saved.text ? (
            <p className="rounded-md bg-muted p-3 text-sm whitespace-pre-line">{saved.text}</p>
          ) : null}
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

  if (automatic) {
    return (
      <Card>
        <CardContent className="space-y-3">
          <p className="font-semibold">Call ended · {formatDuration(ended.durationSec)}</p>
          {busy ? (
            <p role="status">Turning the call into text and saving it. Keep this page open.</p>
          ) : (
            <Button size="lg" className="w-full" onClick={save}>
              Try saving again
            </Button>
          )}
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
          {busy ? "Saving…" : "Save call"}
        </Button>
      </CardContent>
    </Card>
  );
}

/** Turns the pieces into text one at a time, so they stay in order of speaking. */
function useTranscript(roomId: string) {
  const lines = useRef<{ at: number; line: string }[]>([]);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const missed = useRef(0);

  const add = useCallback(
    ({ speaker, blob, startedAt }: Segment) => {
      queue.current = queue.current.then(async () => {
        const form = new FormData();
        form.append("roomId", roomId);
        form.append("file", blob, "call");
        try {
          const { text } = await api<{ text: string }>("/api/calls/transcribe", {
            method: "POST",
            body: form,
          });
          if (text) lines.current.push({ at: startedAt, line: `${speaker}: ${text}` });
        } catch {
          missed.current += 1;
        }
      });
    },
    [roomId],
  );

  const settled = useCallback(async () => {
    await queue.current;
    const sorted = [...lines.current].sort((a, b) => a.at - b.at);
    return { text: sorted.map((entry) => entry.line).join("\n"), missed: missed.current };
  }, []);

  return { add, settled };
}

function InviteStatus({ invite }: { invite: Invite }) {
  const mailto = `mailto:${encodeURIComponent(invite.email ?? "")}?subject=${encodeURIComponent(
    invite.subject,
  )}&body=${encodeURIComponent(invite.text)}`;

  return (
    <div className="space-y-2 rounded-md bg-muted p-3 text-sm" role="status">
      <p>
        {invite.sent
          ? `Invite emailed to ${invite.email}.`
          : invite.reason === "no_email"
            ? "No email is saved for them. Send them the link another way."
            : invite.reason === "not_configured"
              ? "They have not been emailed, because automatic email is not set up. Send them the link."
              : "The email could not be sent. Send the invite yourself."}
      </p>
      <div className="flex flex-wrap gap-2">
        {!invite.sent && invite.email ? (
          <a className={buttonVariants({ variant: "outline" })} href={mailto}>
            Email it from my mail app
          </a>
        ) : null}
        <Button
          variant="outline"
          onClick={() =>
            void navigator.clipboard.writeText(invite.link).then(
              () => toast.success("Link copied."),
              () => toast.error("Could not copy the link."),
            )
          }
        >
          Copy invite link
        </Button>
      </div>
    </div>
  );
}

export function LivekitCallRoom({
  roomId,
  familyId,
  oneToOne,
  people,
}: {
  roomId: string;
  familyId: string;
  oneToOne: boolean;
  people: { id: string; name: string }[];
}) {
  const [credentials, setCredentials] = useState<Credentials | null>(null);
  const [invite, setInvite] = useState<Invite | null>(null);
  const [ended, setEnded] = useState<Ended | null>(null);
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [busy, setBusy] = useState(false);
  const transcript = useTranscript(roomId);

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
      return;
    } finally {
      setBusy(false);
    }
    if (!oneToOne) return;
    try {
      setInvite(await api<Invite>("/api/calls/invite", { method: "POST", json: { memberId: roomId } }));
    } catch (error) {
      toast.error(`Invite not sent: ${errorMessage(error)}`);
    }
  }

  if (ended) {
    return (
      <LogForm
        roomId={roomId}
        familyId={familyId}
        ended={ended}
        people={people}
        transcript={transcript.settled}
        oneToOne={oneToOne}
      />
    );
  }

  if (!credentials) {
    return (
      <Card>
        <CardContent className="space-y-3">
          <p>
            Voice only: your camera is not used. The call is recorded, turned into text and saved
            to the timeline.
          </p>
          {oneToOne ? (
            <p className="text-sm text-muted-foreground">
              Starting the call also sends {people.find((p) => p.id === roomId)?.name ?? "them"} an
              invite to their email.
            </p>
          ) : null}
          <Button size="lg" className="w-full" onClick={join} disabled={busy}>
            <Phone aria-hidden />
            {busy ? "Connecting…" : "Start voice call"}
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {invite ? <InviteStatus invite={invite} /> : null}
      <LiveKitRoom
        serverUrl={credentials.serverUrl}
        token={credentials.token}
        connect
        audio
        video={false}
        onError={(error) => toast.error(error.message)}
        onMediaDeviceFailure={() => toast.error("The microphone is unavailable.")}
      >
        <Stage
          roomId={roomId}
          captions={captions}
          onCaption={addCaption}
          onSegment={transcript.add}
          onHangUp={setEnded}
        />
      </LiveKitRoom>
    </div>
  );
}
