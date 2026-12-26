// Browser only. Records a call twice over: every voice mixed into one file to
// keep, and each speaker on their own in short pieces to turn into text.

/** Speech-to-text takes at most 30 seconds at a time. */
export const SEGMENT_SECONDS = 25;
/** Loudness (0 to 128) below which a piece counts as silence and is not sent. */
const SPEECH_PEAK = 6;

const MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"];

export type Segment = { speaker: string; blob: Blob; startedAt: number };

function createRecorder(stream: MediaStream) {
  const mimeType = MIME_CANDIDATES.find((type) => MediaRecorder.isTypeSupported(type));
  const recorder = new MediaRecorder(stream, {
    ...(mimeType ? { mimeType } : {}),
    audioBitsPerSecond: 32_000,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };
  const done = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || "audio/webm" }));
  });
  return {
    start: () => recorder.start(1000),
    stop: () => {
      // A recorder stops by itself when its track ends.
      if (recorder.state !== "inactive") recorder.stop();
      return done;
    },
  };
}

type Voice = { speaker: string; stop: () => Promise<void> };

export class CallRecorder {
  private readonly context = new AudioContext();
  private readonly mix = this.context.createMediaStreamDestination();
  private readonly mixed = createRecorder(this.mix.stream);
  private readonly voices = new Map<string, Voice>();
  private stopped: Promise<Blob> | null = null;
  /** True once anyone has been heard. */
  heard = false;

  constructor(private readonly onSegment: (segment: Segment) => void) {
    void this.context.resume().catch(() => {});
    this.mixed.start();
  }

  /** Safe to call repeatedly: adds new voices and ends the ones that left. */
  sync(voices: { speaker: string; track: MediaStreamTrack }[]): void {
    if (this.stopped) return;
    const present = new Set(voices.map((voice) => voice.track.id));
    for (const [id, voice] of this.voices) {
      if (present.has(id)) continue;
      this.voices.delete(id);
      void voice.stop();
    }
    for (const { speaker, track } of voices) {
      if (!this.voices.has(track.id)) this.voices.set(track.id, this.listen(speaker, track));
    }
  }

  private listen(speaker: string, track: MediaStreamTrack): Voice {
    const stream = new MediaStream([track]);
    const source = this.context.createMediaStreamSource(stream);
    const analyser = this.context.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser);
    source.connect(this.mix);
    const samples = new Uint8Array(analyser.fftSize);

    const begin = () => {
      const recorder = createRecorder(stream);
      recorder.start();
      return { recorder, startedAt: Date.now(), peak: 0 };
    };
    let piece = begin();
    const sending: Promise<void>[] = [];
    const finish = ({ recorder, startedAt, peak }: ReturnType<typeof begin>) => {
      sending.push(
        recorder.stop().then((blob) => {
          if (peak < SPEECH_PEAK || blob.size === 0) return;
          this.heard = true;
          this.onSegment({ speaker, blob, startedAt });
        }),
      );
    };

    const timer = setInterval(() => {
      analyser.getByteTimeDomainData(samples);
      for (const sample of samples) piece.peak = Math.max(piece.peak, Math.abs(sample - 128));
      if (Date.now() - piece.startedAt >= SEGMENT_SECONDS * 1000) {
        const full = piece;
        // Start the next piece first, so nothing is lost between the two.
        piece = begin();
        finish(full);
      }
    }, 40);

    return {
      speaker,
      stop: async () => {
        clearInterval(timer);
        finish(piece);
        source.disconnect();
        await Promise.all(sending);
      },
    };
  }

  /** Ends every recording and returns the mixed audio of the whole call. */
  stop(): Promise<Blob> {
    this.stopped ??= (async () => {
      const voices = [...this.voices.values()];
      this.voices.clear();
      await Promise.all(voices.map((voice) => voice.stop()));
      const blob = await this.mixed.stop();
      await this.context.close().catch(() => {});
      return blob;
    })();
    return this.stopped;
  }
}
