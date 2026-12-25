import "server-only";
import { HttpError } from "@/lib/http";

export const MAX_AUDIO_BYTES = 5 * 1024 * 1024;
/** Saaras REST takes up to 30 s; allow for encoder padding. */
export const MAX_AUDIO_SECONDS = 30.5;

export type AudioKind = "wav" | "ogg" | "webm" | "mp3" | "m4a";

const MIME: Record<AudioKind, string> = {
  wav: "audio/wav",
  ogg: "audio/ogg",
  webm: "audio/webm",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
};

const ascii = (bytes: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...bytes.subarray(start, end));

/** Identifies the container from magic bytes; the client's MIME type is ignored. */
export function sniffAudio(bytes: Uint8Array): AudioKind | null {
  if (bytes.length < 12) return null;
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WAVE") return "wav";
  if (ascii(bytes, 0, 4) === "OggS") return "ogg";
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return "webm";
  }
  if (ascii(bytes, 0, 3) === "ID3") return "mp3";
  if (bytes[0] === 0xff && [0xfb, 0xf3, 0xf2].includes(bytes[1]!)) return "mp3";
  if (ascii(bytes, 4, 8) === "ftyp") return "m4a";
  return null;
}

/** Duration from a WAV header. Other containers are capped by the STT service. */
export function wavDurationSeconds(bytes: Uint8Array): number | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;
  let byteRate = 0;
  while (offset + 8 <= bytes.length) {
    const id = ascii(bytes, offset, offset + 4);
    const size = view.getUint32(offset + 4, true);
    if (id === "fmt " && offset + 20 <= bytes.length) byteRate = view.getUint32(offset + 16, true);
    if (id === "data") return byteRate > 0 ? size / byteRate : null;
    offset += 8 + size + (size % 2);
  }
  return null;
}

export type ValidAudio = {
  bytes: Uint8Array<ArrayBuffer>;
  ext: AudioKind;
  mimeType: string;
  durationSec: number | null;
};

export async function validateAudioFile(file: unknown): Promise<ValidAudio> {
  if (!(file instanceof Blob)) throw new HttpError(400, "An audio file is required.");
  if (file.size === 0) throw new HttpError(400, "The recording is empty.");
  if (file.size > MAX_AUDIO_BYTES) throw new HttpError(413, "The recording is larger than 5 MB.");

  const bytes = new Uint8Array(await file.arrayBuffer());
  const ext = sniffAudio(bytes);
  if (!ext) throw new HttpError(415, "That file is not a supported audio format.");

  const durationSec = ext === "wav" ? wavDurationSeconds(bytes) : null;
  if (durationSec !== null && durationSec > MAX_AUDIO_SECONDS) {
    throw new HttpError(400, "Recordings can be at most 30 seconds.");
  }
  return { bytes, ext, mimeType: MIME[ext], durationSec };
}

/** Rejects oversized uploads before the body is buffered. */
export function assertContentLength(request: Request): void {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_AUDIO_BYTES + 64 * 1024) {
    throw new HttpError(413, "The recording is larger than 5 MB.");
  }
}
