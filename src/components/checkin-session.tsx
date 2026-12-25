"use client";

import { Mic, Phone, Square } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRecorder } from "@/hooks/use-recorder";
import { api, errorMessage } from "@/lib/client-api";

type Turn = { role: "agent" | "relative"; text: string };

type StartResponse =
  | { mode: "sandbox"; reply: string; audio: string | null }
  | {
      mode: "voice-agent";
      orgId: string;
      workspaceId: string;
      appId: string;
      userIdentifier: string;
      languageName: string | null;
      agentVariables: Record<string, string>;
    };

function toBlobUrl(base64: string): string {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
}

export function CheckinSession({
  members,
  initialMemberId,
  phoneEnabled,
}: {
  members: { id: string; name: string }[];
  initialMemberId?: string;
  phoneEnabled: boolean;
}) {
  const [memberId, setMemberId] = useState(initialMemberId ?? members[0]?.id ?? "");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [phase, setPhase] = useState<"idle" | "sandbox" | "agent" | "saved">("idle");
  const [busy, setBusy] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const agentRef = useRef<{ stop: () => Promise<void> } | null>(null);
  const recorder = useRecorder();
  const { recording, reset } = recorder;

  useEffect(() => () => void agentRef.current?.stop(), []);
  useEffect(
    () => () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    },
    [audioUrl],
  );

  const say = useCallback((reply: string, audio: string | null) => {
    setTurns((current) => [...current, { role: "agent", text: reply }]);
    setAudioUrl(audio ? toBlobUrl(audio) : null);
  }, []);

  async function startVoiceAgent(config: Extract<StartResponse, { mode: "voice-agent" }>) {
    const sdk = await import("sarvam-conv-ai-sdk/browser");
    const agent = new sdk.ConversationAgent({
      // The real key stays on the server: this proxy adds it.
      apiKey: "server-proxied",
      baseUrl: `${window.location.origin}/api/calls/agent-checkin/session/`,
      platform: "browser",
      config: {
        user_identifier_type: "custom",
        user_identifier: config.userIdentifier,
        org_id: config.orgId,
        workspace_id: config.workspaceId,
        app_id: config.appId,
        interaction_type: sdk.InteractionType.CALL,
        input_sample_rate: 16000,
        output_sample_rate: 16000,
        agent_variables: config.agentVariables,
        ...(config.languageName
          ? { initial_language_name: config.languageName as never }
          : {}),
      },
      audioInterface: new sdk.BrowserAudioInterface(),
      textCallback: async (message: { text?: string }) => {
        if (message.text) setTurns((t) => [...t, { role: "agent", text: message.text! }]);
      },
      endCallback: async () => setPhase("idle"),
    });
    agentRef.current = agent;
    await agent.start();
    if (!(await agent.waitForConnect(10))) throw new Error("The voice agent did not connect.");
    setPhase("agent");
  }

  async function start() {
    setBusy(true);
    setTurns([]);
    try {
      const response = await api<StartResponse>("/api/calls/agent-checkin", {
        method: "POST",
        json: { memberId },
      });
      if (response.mode === "voice-agent") await startVoiceAgent(response);
      else {
        setPhase("sandbox");
        say(response.reply, response.audio);
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function phone() {
    setBusy(true);
    try {
      await api("/api/calls/agent-checkin", { method: "POST", json: { memberId, mode: "phone" } });
      toast.success("Calling now.");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!recording) return;
    const timer = setTimeout(async () => {
      setBusy(true);
      const form = new FormData();
      form.append("memberId", memberId);
      form.append("history", JSON.stringify(turns.slice(-14)));
      form.append("file", recording.blob, "turn");
      try {
        const next = await api<{ heard: string; reply: string; audio: string | null }>(
          "/api/calls/agent-checkin/turn",
          { method: "POST", body: form },
        );
        setTurns((current) => [...current, { role: "relative", text: next.heard.slice(0, 1000) }]);
        say(next.reply, next.audio);
      } catch (error) {
        toast.error(errorMessage(error));
      } finally {
        setBusy(false);
        reset();
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [recording, reset, memberId, turns, say]);

  async function finish() {
    setBusy(true);
    try {
      await api("/api/calls/agent-checkin/finish", {
        method: "POST",
        json: { memberId, history: turns.slice(-16) },
      });
      setPhase("saved");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function stopAgent() {
    await agentRef.current?.stop();
    agentRef.current = null;
    setPhase("idle");
  }

  const spoke = turns.some((turn) => turn.role === "relative");

  return (
    <Card>
      <CardContent className="space-y-3">
        <div>
          <Label htmlFor="checkin-member">Who is checking in?</Label>
          <Select
            id="checkin-member"
            value={memberId}
            disabled={phase !== "idle"}
            onChange={(event) => setMemberId(event.target.value)}
          >
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </Select>
        </div>

        {turns.length > 0 ? (
          <ol className="space-y-2" aria-live="polite">
            {turns.map((turn, index) => (
              <li
                key={index}
                className={
                  turn.role === "agent"
                    ? "rounded-md bg-secondary p-3"
                    : "ml-8 rounded-md bg-muted p-3"
                }
              >
                <span className="sr-only">{turn.role === "agent" ? "Assistant" : "Reply"}: </span>
                {turn.text}
              </li>
            ))}
          </ol>
        ) : null}

        {phase === "idle" ? (
          <>
            <Button size="lg" className="w-full" onClick={start} disabled={busy}>
              <Mic aria-hidden />
              {busy ? "Starting…" : "Start check-in here"}
            </Button>
            {phoneEnabled ? (
              <Button variant="outline" className="w-full" onClick={phone} disabled={busy}>
                <Phone aria-hidden />
                Call their phone instead
              </Button>
            ) : null}
          </>
        ) : null}

        {phase === "sandbox" ? (
          <>
            {audioUrl ? <audio controls autoPlay src={audioUrl} className="w-full" /> : null}
            <Button
              size="lg"
              className="w-full"
              disabled={busy}
              variant={recorder.isRecording ? "destructive" : "default"}
              onClick={() => (recorder.isRecording ? recorder.stop() : void recorder.start())}
            >
              {recorder.isRecording ? <Square aria-hidden /> : <Mic aria-hidden />}
              {recorder.isRecording
                ? `Stop (${recorder.secondsLeft}s)`
                : busy
                  ? "Thinking…"
                  : "Tap to answer"}
            </Button>
            <Button
              variant="outline"
              className="w-full"
              disabled={busy || recorder.isRecording || !spoke}
              onClick={finish}
            >
              Finish and save
            </Button>
          </>
        ) : null}

        {phase === "agent" ? (
          <Button size="lg" variant="destructive" className="w-full" onClick={stopAgent}>
            <Square aria-hidden />
            End check-in
          </Button>
        ) : null}

        {phase === "saved" ? (
          <>
            <p role="status">Check-in saved.</p>
            <Link className={buttonVariants()} href={`/dashboard/family/${memberId}`}>
              See what to remember
            </Link>
          </>
        ) : null}

        {recorder.error ? (
          <p role="alert" className="text-sm text-destructive">
            {recorder.error}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
