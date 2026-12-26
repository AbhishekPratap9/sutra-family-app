import { createHash } from "node:crypto";
import { AccessToken, TokenVerifier } from "livekit-server-sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "../helpers/fake-supabase";

const USER = "11111111-1111-4111-8111-111111111111";
const FAMILY = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MEMBER = "a0000000-0000-4000-8000-000000000001";
const KEY = "APItestkey";
const SECRET = "test-secret-that-is-long-enough-for-hs256-signing";

let fake: ReturnType<typeof createFakeSupabase>;
let admin: ReturnType<typeof createFakeSupabase>;
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => fake.client }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => admin.client }));
vi.mock("@/lib/env.public", () => ({
  publicEnv: { NEXT_PUBLIC_LIVEKIT_URL: "wss://demo.livekit.cloud" },
  isSupabaseConfigured: () => true,
  getSupabasePublicEnv: () => ({ url: "https://example.supabase.co", key: "k" }),
}));

import { POST as token } from "@/app/api/livekit/token/route";
import { POST as webhook } from "@/app/api/webhooks/livekit/route";
import { callInteractionId, parseRoomName, roomName } from "@/lib/livekit";
import { resetMemoryLimits } from "@/lib/security/rate-limit";

const ROOM = roomName(FAMILY, MEMBER);

beforeEach(() => {
  vi.stubEnv("LIVEKIT_API_KEY", KEY);
  vi.stubEnv("LIVEKIT_API_SECRET", SECRET);
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("VERCEL", "");
  resetMemoryLimits();
  fake = createFakeSupabase({
    userId: USER,
    tables: {
      family_members: [{ id: MEMBER, family_id: FAMILY, display_name: "Amma", user_id: null }],
    },
  });
  admin = createFakeSupabase({
    userId: null,
    tables: {
      family_members: [{ id: MEMBER, family_id: FAMILY, last_contact_at: null }],
      webhook_events: [{ event_id: "livekit:company:RM_abc123" }],
    },
  });
});

const requestToken = (roomId: string) =>
  token(
    new Request("http://app.test/api/livekit/token", {
      method: "POST",
      body: JSON.stringify({ roomId }),
      headers: { host: "app.test", "content-type": "application/json" },
    }),
  );

async function signedWebhook(event: Record<string, unknown>, secret = SECRET) {
  const body = JSON.stringify(event);
  const access = new AccessToken(KEY, secret);
  access.sha256 = createHash("sha256").update(body).digest("base64");
  return webhook(
    new Request("http://app.test/api/webhooks/livekit", {
      method: "POST",
      body,
      headers: {
        authorization: await access.toJwt(),
        "content-type": "application/webhook+json",
      },
    }),
  );
}

describe("POST /api/livekit/token", () => {
  it("mints a 30 minute token with only the minimal grants", async () => {
    const response = await requestToken(MEMBER);
    const body = await response.json();
    expect(response.status, JSON.stringify(body)).toBe(200);
    expect(body).toMatchObject({ roomName: ROOM, serverUrl: "wss://demo.livekit.cloud" });

    const claims = await new TokenVerifier(KEY, SECRET).verify(body.token);
    expect(claims.video).toEqual({
      roomJoin: true,
      room: ROOM,
      canPublish: true,
      canSubscribe: true,
      canPublishSources: ["microphone"],
    });
    expect(claims.sub).toMatch(new RegExp(`^${USER}:`));
    const payload = JSON.parse(Buffer.from(body.token.split(".")[1], "base64url").toString());
    expect(payload.exp - payload.nbf).toBe(30 * 60);
  });

  it("returns 404 for a room outside the caller's family and 401 when signed out", async () => {
    expect((await requestToken("b0000000-0000-4000-8000-000000000009")).status).toBe(404);
    fake = createFakeSupabase({ userId: null });
    expect((await requestToken(MEMBER)).status).toBe(401);
  });
});

describe("POST /api/webhooks/livekit", () => {
  const finished = {
    id: "EV_1",
    event: "room_finished",
    createdAt: "1000300",
    room: { sid: "RM_abc123", name: ROOM, creationTime: "1000000" },
  };

  it("rejects a bad signature", async () => {
    const response = await signedWebhook(finished, "some-other-secret-that-is-also-quite-long");
    expect(response.status).toBe(401);
    expect(admin.tables.interactions ?? []).toHaveLength(0);
  });

  it("logs the finished call with its duration", async () => {
    expect((await signedWebhook(finished)).status).toBe(200);
    expect(admin.tables.interactions).toMatchObject([
      { id: callInteractionId("RM_abc123", MEMBER), channel: "webrtc", duration_sec: 300 },
    ]);
    expect(admin.tables.family_members![0]!.last_contact_at).toBeTruthy();
  });

  it("ignores a room nobody else joined", async () => {
    admin.tables.webhook_events!.length = 0;
    expect((await signedWebhook(finished)).status).toBe(200);
    expect(admin.tables.interactions ?? []).toHaveLength(0);
  });
});

describe("room names", () => {
  it("round-trips and rejects anything else", () => {
    expect(parseRoomName(ROOM)).toEqual({ familyId: FAMILY, roomId: MEMBER });
    expect(parseRoomName("family-x-y")).toBeNull();
    expect(callInteractionId("RM_a", MEMBER)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-a/);
  });
});
