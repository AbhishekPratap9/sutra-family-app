"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export const MAX_RECORDING_SECONDS = 30;

const MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/mp4",
  "audio/ogg;codecs=opus",
  "audio/webm",
];

export type Recording = { blob: Blob; url: string; durationSec: number };

/** MediaRecorder with a hard 30 s cap and a live input level. */
export function useRecorder() {
  const [isRecording, setIsRecording] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(MAX_RECORDING_SECONDS);
  const [level, setLevel] = useState(0);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [error, setError] = useState<string | null>(null);
  const stopRef = useRef<() => void>(() => {});

  const stop = useCallback(() => stopRef.current(), []);

  const reset = useCallback(() => {
    setRecording((current) => {
      if (current) URL.revokeObjectURL(current.url);
      return null;
    });
    setSecondsLeft(MAX_RECORDING_SECONDS);
    setError(null);
  }, []);

  const start = useCallback(async () => {
    reset();
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("This browser cannot record audio.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError("Microphone access was not allowed. Enable it in your browser settings.");
      return;
    }

    const mimeType = MIME_CANDIDATES.find((type) => MediaRecorder.isTypeSupported(type));
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    const startedAt = Date.now();

    const audioContext = new AudioContext();
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 512;
    audioContext.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);

    const meter = setInterval(() => {
      analyser.getByteTimeDomainData(samples);
      let peak = 0;
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample - 128));
      setLevel(Math.min(100, (peak / 96) * 100));
      const elapsed = (Date.now() - startedAt) / 1000;
      setSecondsLeft(Math.max(0, Math.ceil(MAX_RECORDING_SECONDS - elapsed)));
      if (elapsed >= MAX_RECORDING_SECONDS) stopRef.current();
    }, 100);

    const release = () => {
      clearInterval(meter);
      for (const track of stream.getTracks()) track.stop();
      void audioContext.close().catch(() => {});
    };

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    recorder.onstop = () => {
      release();
      setIsRecording(false);
      setLevel(0);
      const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
      const durationSec = Math.min(MAX_RECORDING_SECONDS, (Date.now() - startedAt) / 1000);
      setRecording({ blob, url: URL.createObjectURL(blob), durationSec });
    };
    stopRef.current = () => {
      if (recorder.state !== "inactive") recorder.stop();
    };

    recorder.start();
    setIsRecording(true);
  }, [reset]);

  // Release the microphone if the component goes away mid-recording.
  useEffect(() => () => stopRef.current(), []);

  return { isRecording, secondsLeft, level, recording, error, start, stop, reset };
}
