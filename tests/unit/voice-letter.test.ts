import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "../helpers/fake-supabase";

const USER = "11111111-1111-4111-8111-111111111111";
const FAMILY = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MEMBER = "a0000000-0000-4000-8000-000000000001";

let fake: ReturnType<typeof createFakeSupabase>;
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => fake.client }));

import { POST } from "@/app/api/voice-letters/route";
import { sniffAudio, validateAudioFile, wavDurationSeconds } from "@/lib/security/audio-validation";
import { enforceRateLimit, resetMemoryLimits } from "@/lib/security/rate-limit";
import { normaliseKeyterms } from "@/lib/sarvam/stt";
import { splitText } from "@/lib/sarvam/text";

const WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4, 5, 6, 7, 8]);

function wav(seconds: number): Uint8Array<ArrayBuffer> {
  const byteRate = 8000;
  const bytes = new Uint8Array(44 + seconds * byteRate);
  const view = new DataView(bytes.buffer);
  const text = (offset: number, value: string) =>
    [...value].forEach((char, i) => (bytes[offset + i] = char.charCodeAt(0)));
  text(0, "RIFF");
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint32(28, byteRate, true);
  text(36, "data");
  view.setUint32(40, seconds * byteRate, true);
  return bytes;
}

type Call = { url: string; body: unknown; headers: Record<string, string> };
let calls: Call[];

function mockSarvam(overrides: Partial<Record<string, () => Response>> = {}) {
  calls = [];
  vi.stubGlobal("fetch", async (input: unknown, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    const body = init?.body;
    calls.push({
      url,
      body: typeof body === "string" ? JSON.parse(body) : body,
      headers: Object.fromEntries(new Headers(init?.headers)),
    });
    const path = new URL(url).pathname;
    if (overrides[path]) return overrides[path]!();
    if (path === "/speech-to-text") {
      return Response.json({ request_id: "r1", transcript: "Amma, I will visit next week", language_code: "hi-IN" });
    }
    if (path === "/translate") {
      return Response.json({ translated_text: "அம்மா, அடுத்த வாரம் வருவேன்", source_language_code: "hi-IN" });
    }
    if (path === "/text-to-speech") {
      return Response.json({ audios: [Buffer.from("mp3-bytes").toString("base64")] });
    }
    if (path === "/v1/chat/completions") {
      const content = JSON.stringify({
        summary: "A visit is planned for next week.",
        topics: ["Visit"],
        memory_facts: [{ fact_text: "Visiting next week", due_date: null }],
        next_call_starters: ["Which day are you arriving?"],
      });
      return Response.json({ choices: [{ message: { content } }] });
    }
    if (path === "/v2/systemone") {
      return Response.json({
        answers: {
          needs_followup: { type: "noul", noul: 0.9 },
          urgency: { type: "choice", choice: "routine", probabilities: { routine: 0.95, soon: 0.04, urgent_care: 0.01 } },
          mood: { type: "score", probabilities: { "0": 0, "1": 0, "2": 0.1, "3": 0.9, "4": 0 } },
        },
      });
    }
    return Response.json({ error: { code: "not_mocked" } }, { status: 500 });
  });
}

function upload(bytes: Uint8Array<ArrayBuffer>, memberId = MEMBER, headers: Record<string, string> = {}) {
  const form = new FormData();
  form.append("memberId", memberId);
  form.append("durationSec", "10");
  form.append("file", new Blob([bytes]), "letter");
  return POST(
    new Request("http://app.test/api/voice-letters", {
      method: "POST",
      body: form,
      headers: { host: "app.test", ...headers },
    }),
  );
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SARVAM_API_KEY", "test-key");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
  vi.stubEnv("VERCEL", "");
  resetMemoryLimits();
  fake = createFakeSupabase({
    userId: USER,
    tables: {
      family_members: [
        {
          id: MEMBER,
          family_id: FAMILY,
          user_id: null,
          preferred_lang: "ta-IN",
          keyterms: ["Madurai", "Raman"],
          sarvam_voice_speaker: "shubh_enhi_companion",
          last_contact_at: null,
        },
      ],
    },
  });
  mockSarvam();
});

// isSupabaseConfigured reads values captured at import, so stub the module too.
vi.mock("@/lib/env.public", () => ({
  publicEnv: {},
  isSupabaseConfigured: () => true,
  getSupabasePublicEnv: () => ({ url: "https://example.supabase.co", key: "k" }),
}));

describe("POST /api/voice-letters", () => {
  it("runs saaras, mayura and bulbul and stores both recordings", async () => {
    const response = await upload(WEBM);
    const body = await response.json();
    expect(response.status, JSON.stringify(body)).toBe(201);

    const [stt, translation, tts] = calls;
    const form = stt!.body as FormData;
    expect(new URL(stt!.url).pathname).toBe("/speech-to-text");
    expect(stt!.headers["api-subscription-key"]).toBe("test-key");
    expect(form.get("model")).toBe("saaras:v4");
    expect(form.get("mode")).toBe("codemix");
    expect(JSON.parse(String(form.get("keyterms")))).toEqual(["Madurai", "Raman"]);

    expect(translation!.body).toMatchObject({
      model: "mayura:v1",
      source_language_code: "hi-IN",
      target_language_code: "ta-IN",
      mode: "modern-colloquial",
    });
    expect(tts!.body).toEqual({
      text: "அம்மா, அடுத்த வாரம் வருவேன்",
      language_code: "ta-IN",
      model: "bulbul:v4-flash",
      speaker: "vijay_ta_narration",
      output_audio_codec: "mp3",
    });

    const id = body.interaction.id;
    expect([...fake.files.keys()]).toEqual([`${FAMILY}/${id}-src.webm`, `${FAMILY}/${id}-tts.mp3`]);
    expect(Buffer.from(fake.files.get(`${FAMILY}/${id}-tts.mp3`)!).toString()).toBe("mp3-bytes");
    expect(body.audio.translated).toContain("-tts.mp3");
    expect(fake.tables.family_members![0]!.last_contact_at).toBeTruthy();
    expect(fake.tables.memory_facts).toMatchObject([{ fact_text: "Visiting next week", member_id: MEMBER }]);
    expect(body.interaction.prism_flags).toMatchObject({ mood: { label: "Content" } });
  });

  it("keeps the translated text when speech synthesis fails", async () => {
    mockSarvam({ "/text-to-speech": () => Response.json({}, { status: 500 }) });
    const response = await upload(WEBM);
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body.interaction.translated_audio_path).toBeNull();
    expect(body.warnings).toHaveLength(1);
  });

  it("delivers the letter even when both analysis models fail", async () => {
    const down = () => Response.json({}, { status: 500 });
    mockSarvam({ "/v1/chat/completions": down, "/v2/systemone": down });
    const response = await upload(WEBM);
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body.audio.translated).toContain("-tts.mp3");
    expect(body.interaction.summary_json).toBeNull();
    expect(body.interaction.prism_flags).toBeNull();
  });

  it("removes the upload and saves nothing when transcription fails", async () => {
    mockSarvam({ "/speech-to-text": () => Response.json({}, { status: 500 }) });
    const response = await upload(WEBM);
    expect(response.status).toBe(502);
    expect(fake.files.size).toBe(0);
    expect(fake.tables.interactions ?? []).toHaveLength(0);
  });

  it("refuses signed-out, cross-site and unknown-member requests", async () => {
    expect((await upload(WEBM, "b0000000-0000-4000-8000-000000000009")).status).toBe(404);
    expect((await upload(WEBM, MEMBER, { origin: "https://evil.test" })).status).toBe(403);
    fake = createFakeSupabase({ userId: null });
    expect((await upload(WEBM)).status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it("rejects files that are not audio", async () => {
    const response = await upload(new TextEncoder().encode("<script>alert(1)</script>"));
    expect(response.status).toBe(415);
    expect(calls).toHaveLength(0);
  });
});

describe("audio validation", () => {
  it("recognises each supported container by magic bytes", () => {
    const pad = (head: number[]) => new Uint8Array([...head, ...Array(12).fill(0)]);
    const chars = (value: string) => [...value].map((c) => c.charCodeAt(0));
    expect(sniffAudio(wav(1))).toBe("wav");
    expect(sniffAudio(pad(chars("OggS")))).toBe("ogg");
    expect(sniffAudio(WEBM)).toBe("webm");
    expect(sniffAudio(pad(chars("ID3")))).toBe("mp3");
    expect(sniffAudio(pad([0xff, 0xfb]))).toBe("mp3");
    expect(sniffAudio(pad([0, 0, 0, 24, ...chars("ftyp")]))).toBe("m4a");
    expect(sniffAudio(pad(chars("%PDF")))).toBeNull();
  });

  it("enforces emptiness, size and duration limits", async () => {
    await expect(validateAudioFile(new Blob([]))).rejects.toMatchObject({ status: 400 });
    await expect(validateAudioFile(new Blob([new Uint8Array(5 * 1024 * 1024 + 1)]))).rejects.toMatchObject(
      { status: 413 },
    );
    expect(wavDurationSeconds(wav(12))).toBe(12);
    await expect(validateAudioFile(new Blob([wav(45)]))).rejects.toMatchObject({ status: 400 });
  });
});

describe("limits", () => {
  it("allows 20 voice letters an hour per user, then returns 429", async () => {
    for (let i = 0; i < 20; i += 1) await enforceRateLimit("voiceLetter", USER);
    await expect(enforceRateLimit("voiceLetter", USER)).rejects.toMatchObject({ status: 429 });
    await expect(enforceRateLimit("voiceLetter", "someone-else")).resolves.toBeUndefined();
  });

  it("fails closed on Vercel when Redis is not configured", async () => {
    vi.stubEnv("VERCEL", "1");
    await expect(enforceRateLimit("voiceLetter", USER)).rejects.toMatchObject({ name: "ConfigError" });
  });

  it("trims keyterms to the API limits and splits long text", () => {
    const terms = normaliseKeyterms([" a ", "a", "x".repeat(80), ...Array.from({ length: 60 }, (_, i) => `t${i}`)]);
    expect(terms).toHaveLength(50);
    expect(terms[1]).toHaveLength(64);
    const chunks = splitText("This is a sentence. ".repeat(200), 1000);
    expect(chunks.every((chunk) => chunk.length <= 1000)).toBe(true);
    expect(chunks.join(" ").replace(/\s+/g, " ")).toBe("This is a sentence. ".repeat(200).trim());
  });
});
