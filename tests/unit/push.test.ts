import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "../helpers/fake-supabase";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc123";

let fake: ReturnType<typeof createFakeSupabase>;
const { sendNotification } = vi.hoisted(() => ({ sendNotification: vi.fn() }));

vi.mock("web-push", () => ({ sendNotification }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => fake.client }));
vi.mock("@/lib/env.public", () => ({
  publicEnv: { NEXT_PUBLIC_VAPID_PUBLIC_KEY: "public-key" },
  isSupabaseConfigured: () => true,
}));

import { DELETE, POST } from "@/app/api/push/subscribe/route";
import { isAllowedPushEndpoint, sendPush } from "@/lib/push";

const target = { endpoint: ENDPOINT, p256dh: "p256", auth: "auth" };
const payload = { title: "Time to call Amma", body: "It has been 4 days.", memberId: "m1" };

const request = (method: string, body: unknown) =>
  new Request("http://app.test/api/push/subscribe", {
    method,
    body: JSON.stringify(body),
    headers: { host: "app.test", "content-type": "application/json" },
  });

beforeEach(() => {
  vi.stubEnv("VAPID_PRIVATE_KEY", "private-key");
  vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");
  sendNotification.mockReset();
  fake = createFakeSupabase({ userId: USER, tables: { push_subscriptions: [] } });
});

describe("push endpoint allowlist", () => {
  it.each([
    ENDPOINT,
    "https://updates.push.services.mozilla.com/wpush/v2/x",
    "https://web.push.apple.com/x",
    "https://wns2-par02p.notify.windows.com/w/?token=x",
  ])("accepts %s", (endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(true);
  });

  it.each([
    "http://fcm.googleapis.com/x",
    "https://169.254.169.254/latest/meta-data",
    "https://localhost/x",
    "https://fcm.googleapis.com.evil.test/x",
    "https://evilpush.apple.com.evil.test/x",
    "https://fcm.googleapis.com:8443/x",
    "https://user:pass@fcm.googleapis.com/x",
    "not a url",
  ])("rejects %s", (endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(false);
  });
});

describe("sendPush", () => {
  it("sends the member id with the VAPID details", async () => {
    sendNotification.mockResolvedValue({});
    expect(await sendPush(target, payload)).toBe("sent");
    const [subscription, body, options] = sendNotification.mock.calls[0]!;
    expect(subscription).toEqual({ endpoint: ENDPOINT, keys: { p256dh: "p256", auth: "auth" } });
    expect(JSON.parse(body)).toEqual(payload);
    expect(options.vapidDetails).toEqual({
      subject: "mailto:test@example.com",
      publicKey: "public-key",
      privateKey: "private-key",
    });
  });

  it.each([
    [410, "gone"],
    [404, "gone"],
    [500, "failed"],
  ])("maps status %i to %s", async (statusCode, result) => {
    sendNotification.mockRejectedValue(Object.assign(new Error("push"), { statusCode }));
    expect(await sendPush(target, payload)).toBe(result);
  });

  it("never posts to a host outside the allowlist", async () => {
    expect(await sendPush({ ...target, endpoint: "https://10.0.0.1/x" }, payload)).toBe("gone");
    expect(sendNotification).not.toHaveBeenCalled();
  });
});

describe("/api/push/subscribe", () => {
  const body = { endpoint: ENDPOINT, keys: { p256dh: "BPabc_-1", auth: "xyz123" } };

  it("saves the subscription under the signed-in user", async () => {
    expect((await POST(request("POST", body))).status).toBe(201);
    expect((await POST(request("POST", body))).status).toBe(201);
    expect(fake.tables.push_subscriptions).toMatchObject([{ user_id: USER, endpoint: ENDPOINT }]);
    expect(fake.tables.push_subscriptions).toHaveLength(1);
  });

  it("rejects an unknown push service and signed-out callers", async () => {
    const bad = { ...body, endpoint: "https://attacker.test/x" };
    expect((await POST(request("POST", bad))).status).toBe(400);
    fake = createFakeSupabase({ userId: null });
    expect((await POST(request("POST", body))).status).toBe(401);
  });

  it("removes only the caller's own subscription", async () => {
    fake.tables.push_subscriptions!.push(
      { id: "1", user_id: OTHER, endpoint: ENDPOINT },
      { id: "2", user_id: USER, endpoint: `${ENDPOINT}-mine` },
    );
    await DELETE(request("DELETE", { endpoint: ENDPOINT }));
    await DELETE(request("DELETE", { endpoint: `${ENDPOINT}-mine` }));
    expect(fake.tables.push_subscriptions).toMatchObject([{ user_id: OTHER }]);
  });
});
