"use client";

import {
  TrackToggle,
  useConnectionState,
  useIsSpeaking,
  useParticipants,
} from "@livekit/components-react";
import { ConnectionState, Track, type Participant } from "livekit-client";
import { Mic, MicOff } from "lucide-react";

function Person({ participant }: { participant: Participant }) {
  const speaking = useIsSpeaking(participant);
  const muted = !participant.isMicrophoneEnabled;
  return (
    <li
      className={`flex items-center justify-between gap-2 rounded-md border p-3 ${
        speaking ? "border-primary bg-muted" : "border-input"
      }`}
    >
      <span className="font-medium">
        {participant.name || "Family"}
        {participant.isLocal ? " (you)" : ""}
      </span>
      <span className="flex items-center gap-2 text-sm text-muted-foreground">
        {muted ? <MicOff aria-hidden className="size-5" /> : <Mic aria-hidden className="size-5" />}
        {muted ? "Muted" : speaking ? "Speaking" : ""}
      </span>
    </li>
  );
}

/** Who is on the call. There is no video. */
export function People() {
  const participants = useParticipants();
  const state = useConnectionState();
  return (
    <div className="space-y-2">
      <p role="status" className="text-sm">
        {state !== ConnectionState.Connected
          ? "Connecting…"
          : participants.length < 2
            ? "Waiting for someone to join…"
            : `${participants.length} on the call`}
      </p>
      <ul className="space-y-2">
        {participants.map((participant) => (
          <Person key={participant.identity} participant={participant} />
        ))}
      </ul>
    </div>
  );
}

export function MicToggle() {
  return (
    <TrackToggle source={Track.Source.Microphone} className="lk-button min-h-(--tap)">
      Mic
    </TrackToggle>
  );
}
