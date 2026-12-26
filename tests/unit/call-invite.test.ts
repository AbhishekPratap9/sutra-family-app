import { TokenVerifier } from "livekit-server-sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "../helpers/fake-supabase";

const USER = "11111111-1111-4111-8111-111111111111";
const FAMILY = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MEMBER = "a0000000-0000-4000-8000-000000000001";
const KEY = "APItestkey";
const SECRET = "test-secret-that-is-long-enough-for-hs256-signing";

let fake: ReturnType<typeof createFakeSupabase>;
let admin: ReturnType<typeof createFakeSupabase>;
const sendMail = vi.fn();
const transcribeMock = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => fake.client }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => admin.client }));
vi.mock("nodemailer", () => ({ createTransport: () => ({ sendMail }) }));
vi.mock("@/lib/sarvam/stt", () => ({ transcribe: (input: unknown) => transcribeMock(input) }));
vi.mock("@/lib/env.public", () => ({
  publicEnv: {
    NEXT_PUBLIC_LIVEKIT_URL: "wss://demo.livekit.cloud",
    NEXT_PUBLIC_APP_URL: "https://sutra.test/",
  },
  isSupabaseConfigured: () => true,
  getSupabasePublicEnv: () => ({ url: "https://example.supabase.co", key: "k" }),
}));

import { POST as invite } from "@/app/api/calls/invite/route";
import { POST as join } from "@/app/api/calls/join/route";
import { POST as transcribeRoute } from "@/app/api/calls/transcribe/route";
import { createInvite, INVITE_TTL_SECONDS, verifyInvite } from "@/lib/call-invite";
import { roomName } from "@/lib/livekit";
import { resetMemoryLimits } from "@/lib/security/rate-limit";

const member = (email: string | null) => ({
  id: MEMBER,
  family_id: FAMILY,
  display_name: "Nani",
  user_id: null,
  email,
  keyterms: ["Pongal"],
});

beforeEach(() => {
  vi.stubEnv("LIVEKIT_API_KEY", KEY);
  vi.stubEnv("LIVEKIT_API_SECRET", SECRET);
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("SMTP_HOST", "smtp.example.test");
  vi.stubEnv("SMTP_USER", "sender@example.test");
  vi.stubEnv("SMTP_PASS", "test-password");
  sendMail.mockReset().mockResolvedValue({});
  transcribeMock.mockReset().mockResolvedValue({ transcript: "namaste" });
  resetMemoryLimits();
  fake = createFakeSupabase({ userId: USER, tables: { family_members: [member("nani@example.test")] } });
  admin = createFakeSupabase({ userId: null, tables: { family_members: [member(null)] } });
});

const post = (handler: (request: Request) => Promise<Response>, body: unknown) =>
  handler(
    new Request("http://app.test/api/calls", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { host: "app.test", "content-type": "application/json" },
    }),
  );

describe("call invite links", () => {
  const invitee = { familyId: FAMILY, memberId: MEMBER, inviter: "Ravi" };

  it("accepts a fresh link and refuses expired or altered ones", () => {
    const token = createInvite(invitee, 0);
    expect(verifyInvite(token, 1000)).toMatchObject(invitee);
    expect(verifyInvite(token, (INVITE_TTL_SECONDS + 1) * 1000)).toBeNull();

    const [body, signature] = token.split(".") as [string, string];
    const forged = Buffer.from(
      JSON.stringify({ ...invitee, memberId: FAMILY, exp: 9_999_999_999 }),
    ).toString("base64url");
    for (const bad of [`${forged}.${signature}`, `${body}.x`, body, `${token}.more`, ""]) {
      expect(verifyInvite(bad, 1000), bad).toBeNull();
    }
  });
});

describe("POST /api/calls/invite", () => {
  it("emails the join link to the relative", async () => {
    const body = await (await post(invite, { memberId: MEMBER })).json();
    expect(body).toMatchObject({ sent: true, reason: null });
    expect(body.link).toMatch(/^https:\/\/sutra\.test\/join#/);
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "nani@example.test", text: expect.stringContaining(body.link) }),
    );
    expect(sendMail.mock.calls[0]![0].text).toContain("recorded");
  });

  it("returns the link to share when mail is not set up, missing or failing", async () => {
    vi.stubEnv("SMTP_PASS", "");
    expect(await (await post(invite, { memberId: MEMBER })).json()).toMatchObject({
      sent: false,
      reason: "not_configured",
    });
    vi.stubEnv("SMTP_PASS", "test-password");
    sendMail.mockRejectedValue(new Error("nani@example.test rejected"));
    expect(await (await post(invite, { memberId: MEMBER })).json()).toMatchObject({
      sent: false,
      reason: "failed",
    });
    fake = createFakeSupabase({ userId: USER, tables: { family_members: [member(null)] } });
    expect(await (await post(invite, { memberId: MEMBER })).json()).toMatchObject({
      reason: "no_email",
    });
  });

  it("refuses signed-out callers and members they cannot see", async () => {
    expect((await post(invite, { memberId: FAMILY })).status).toBe(404);
    fake = createFakeSupabase({ userId: null });
    expect((await post(invite, { memberId: MEMBER })).status).toBe(401);
    expect(sendMail).not.toHaveBeenCalled();
  });
});

describe("POST /api/calls/join", () => {
  const token = () => createInvite({ familyId: FAMILY, memberId: MEMBER, inviter: "Ravi" });

  it("gives a guest a microphone-only pass to that one room", async () => {
    const response = await post(join, { token: token(), consent: true });
    expect(response.status).toBe(200);
    const claims = await new TokenVerifier(KEY, SECRET).verify((await response.json()).token);
    expect(claims.video).toEqual({
      roomJoin: true,
      room: roomName(FAMILY, MEMBER),
      canPublish: true,
      canSubscribe: true,
      canPublishSources: ["microphone"],
    });
    expect(claims.sub).toMatch(/^guest:/);
  });

  it("needs consent, a valid link and a member who still exists", async () => {
    expect((await post(join, { token: token() })).status).toBe(400);
    expect((await post(join, { token: "made.up", consent: true })).status).toBe(401);
    admin = createFakeSupabase({ userId: null, tables: { family_members: [] } });
    expect((await post(join, { token: token(), consent: true })).status).toBe(401);
  });
});

describe("POST /api/calls/transcribe", () => {
  const upload = (bytes: number[]) => {
    const form = new FormData();
    form.append("roomId", MEMBER);
    form.append("file", new Blob([new Uint8Array(bytes)]), "call");
    return transcribeRoute(
      new Request("http://app.test/api/calls/transcribe", {
        method: "POST",
        body: form,
        headers: { host: "app.test" },
      }),
    );
  };
  const WEBM = [0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0, 0];

  it("turns a piece of the call into text with the family's key words", async () => {
    expect(await (await upload(WEBM)).json()).toEqual({ text: "namaste" });
    expect(transcribeMock).toHaveBeenCalledWith(expect.objectContaining({ keyterms: ["Pongal"] }));
  });

  it("rejects non-audio and signed-out uploads", async () => {
    expect((await upload([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])).status).toBe(415);
    fake = createFakeSupabase({ userId: null });
    expect((await upload(WEBM)).status).toBe(401);
    expect(transcribeMock).not.toHaveBeenCalled();
  });
});
