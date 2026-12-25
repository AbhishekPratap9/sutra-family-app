"use client";

import { Mic, RotateCcw, Send, Square } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useRecorder } from "@/hooks/use-recorder";
import { api, errorMessage } from "@/lib/client-api";
import { languageName } from "@/lib/languages";

type SendResult = {
  interaction: { transcript_raw: string | null; transcript_translated: string | null };
  audio: { original: string | null; translated: string | null };
  warnings: string[];
};

export function VoiceLetterRecorder({
  memberId,
  memberName,
  language,
}: {
  memberId: string;
  memberName: string;
  language: string;
}) {
  const router = useRouter();
  const { isRecording, secondsLeft, level, recording, error, start, stop, reset } = useRecorder();
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<SendResult | null>(null);

  async function send() {
    if (!recording) return;
    setSending(true);
    const form = new FormData();
    form.append("memberId", memberId);
    form.append("durationSec", String(Math.round(recording.durationSec)));
    form.append("file", recording.blob, "letter");
    try {
      const response = await api<SendResult>("/api/voice-letters", { method: "POST", body: form });
      setResult(response);
      reset();
      for (const warning of response.warnings) toast.warning(warning);
      toast.success("Voice letter ready.");
      router.refresh();
    } catch (sendError) {
      // The recording stays, so it can be sent again.
      toast.error(errorMessage(sendError));
    } finally {
      setSending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Voice letter to {memberName}</CardTitle>
        <p className="text-sm text-muted-foreground">
          Speak any way you like, up to 30 seconds. They will hear it in {languageName(language)}.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {isRecording ? (
          <>
            <p className="text-3xl font-semibold tabular-nums" role="timer">
              0:{String(secondsLeft).padStart(2, "0")}
            </p>
            <meter
              className="h-4 w-full"
              min={0}
              max={100}
              value={level}
              aria-label="Microphone level"
            />
            <Button size="lg" variant="destructive" className="w-full" onClick={stop}>
              <Square aria-hidden />
              Stop
            </Button>
          </>
        ) : recording ? (
          <>
            <audio controls src={recording.url} className="w-full" />
            <div className="flex gap-2">
              <Button size="lg" className="flex-1" onClick={send} disabled={sending}>
                <Send aria-hidden />
                {sending ? "Translating…" : "Send"}
              </Button>
              <Button size="lg" variant="outline" onClick={reset} disabled={sending}>
                <RotateCcw aria-hidden />
                Redo
              </Button>
            </div>
          </>
        ) : (
          <Button
            size="lg"
            className="w-full"
            onClick={() => {
              setResult(null);
              void start();
            }}
          >
            <Mic aria-hidden />
            Record
          </Button>
        )}

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        {result && !recording && !isRecording ? (
          <div className="space-y-2 rounded-md bg-muted p-3" aria-live="polite">
            <p className="text-sm text-muted-foreground">
              You said: {result.interaction.transcript_raw}
            </p>
            <p lang={language} className="text-base">
              {result.interaction.transcript_translated}
            </p>
            {result.audio.translated ? (
              <audio controls src={result.audio.translated} className="w-full" />
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
