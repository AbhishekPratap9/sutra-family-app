import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "../helpers/fake-supabase";

const FAMILY = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MEMBER = "a0000000-0000-4000-8000-000000000001";
const SECRET = "webhook-secret-for-tests-only";

let admin: ReturnType<typeof createFakeSupabase>;
const { analyseTranscript, saveAnalysis } = vi.hoisted(() => ({
  analyseTranscript: vi.fn(),
  saveAnalysis: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => admin.client }));
vi.mock("@/lib/analysis", () => ({ analyseTranscript, saveAnalysis }));
vi.mock("@/lib/env.public", () => ({ publicEnv: {}, isSupabaseConfigured: () => true }));

import { POST } from "@/app/api/webhooks/sarvam/route";

const event = {
  event_id: "evt-1",
  member_id: MEMBER,
  duration_sec: 95,
  transcript: [
    { role: "assistant", content: "How are you?" },
    { role: "user", content: "The doctor visit is on Friday." },
  ],
};

const deliver = (body: unknown = event, headers: Record<string, string> = {}) =>
  POST(
    new Request("http://app.test/api/webhooks/sarvam", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "x-sarvam-webhook-secret": SECRET, ...headers },
    }),
  );

beforeEach(() => {
  vi.stubEnv("SARVAM_WEBHOOK_SECRET", SECRET);
  analyseTranscript.mockReset().mockResolvedValue({ summary: null, prism: null });
  saveAnalysis.mockReset();
  admin = createFakeSupabase({
    userId: null,
    unique: { webhook_events: "event_id" },
    tables: {
      family_members: [{ id: MEMBER, family_id: FAMILY, preferred_lang: "ta-IN" }],
      webhook_events: [],
      interactions: [],
    },
  });
});

describe("POST /api/webhooks/sarvam", () => {
  it("rejects a missing or wrong secret before writing anything", async () => {
    expect((await deliver(event, { "x-sarvam-webhook-secret": "wrong" })).status).toBe(401);
    expect((await deliver(event, { "x-sarvam-webhook-secret": "" })).status).toBe(401);
    expect(admin.tables.webhook_events).toHaveLength(0);
    expect(admin.tables.interactions).toHaveLength(0);
  });

  it("accepts the secret as a bearer token", async () => {
    const response = await deliver(event, {
      "x-sarvam-webhook-secret": "",
      authorization: `Bearer ${SECRET}`,
    });
    expect(response.status).toBe(200);
  });

  it("stores the relative's words and analyses them", async () => {
    expect((await deliver()).status).toBe(200);
    expect(admin.tables.interactions).toMatchObject([
      {
        family_id: FAMILY,
        channel: "ai_call",
        duration_sec: 95,
        transcript_raw: "The doctor visit is on Friday.",
      },
    ]);
    expect(analyseTranscript.mock.calls[0]![0]).toBe("The doctor visit is on Friday.");
    expect(saveAnalysis).toHaveBeenCalledTimes(1);
  });

  it("processes a repeated event once", async () => {
    await deliver();
    expect(await (await deliver()).json()).toEqual({ ok: true, duplicate: true });
    expect(admin.tables.interactions).toHaveLength(1);
    expect(analyseTranscript).toHaveBeenCalledTimes(1);
  });

  it("lets a retry through after a failure", async () => {
    analyseTranscript.mockRejectedValueOnce(new Error("boom"));
    expect((await deliver()).status).toBe(500);
    expect(admin.tables.webhook_events).toHaveLength(0);
    expect((await deliver()).status).toBe(200);
  });

  it("ignores an unknown member and rejects a malformed body", async () => {
    const unknown = { ...event, member_id: "b0000000-0000-4000-8000-000000000009" };
    expect(await (await deliver(unknown)).json()).toEqual({ ok: true, ignored: true });
    expect((await deliver({ event_id: "x" })).status).toBe(400);
    expect(admin.tables.interactions).toHaveLength(0);
  });
});
