import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "../helpers/fake-supabase";

const OWNER = "11111111-1111-4111-8111-111111111111";
const RELATIVE = "22222222-2222-4222-8222-222222222222";
const FAMILY = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MEMBER = "a0000000-0000-4000-8000-000000000001";
const SECRET = "cron-secret-for-tests-only";
const NOW = new Date("2026-03-10T06:30:00Z"); // 12:00 in Kolkata

let admin: ReturnType<typeof createFakeSupabase>;
const { sendPush } = vi.hoisted(() => ({
  sendPush: vi.fn<(target: unknown, payload: { memberId: string }) => Promise<string>>(),
}));

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => admin.client }));
vi.mock("@/lib/push", () => ({ sendPush }));
vi.mock("@/lib/env.public", () => ({ publicEnv: {}, isSupabaseConfigured: () => true }));

import { POST } from "@/app/api/cron/nudges/route";
import { dispatchNudges, purgeExpiredAudio } from "@/lib/nudges";

const noonIsQuiet = { quiet_hours_start: "11:00", quiet_hours_end: "13:00" };
const awake = { timezone: "Asia/Kolkata", quiet_hours_start: "22:00", quiet_hours_end: "07:30" };
const overdue = {
  id: MEMBER,
  family_id: FAMILY,
  user_id: null,
  display_name: "Amma",
  cadence_days: 3,
  created_at: "2026-01-01T00:00:00Z",
  last_contact_at: "2026-03-05T06:30:00Z",
  ...awake,
};
const owner = { ...overdue, id: "owner-row", user_id: OWNER, last_contact_at: NOW.toISOString() };

type Admin = Parameters<typeof dispatchNudges>[0];
const run = () => dispatchNudges(admin.client as unknown as Admin, NOW);

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", SECRET);
  sendPush.mockReset();
  sendPush.mockResolvedValue("sent");
  admin = createFakeSupabase({
    userId: null,
    tables: {
      families: [{ id: FAMILY, created_by: OWNER }],
      family_members: [{ ...overdue }, { ...owner }],
      push_subscriptions: [{ id: "s1", user_id: OWNER, endpoint: "e1" }],
      scheduled_nudges: [],
      interactions: [],
    },
  });
});

describe("POST /api/cron/nudges", () => {
  const call = (authorization?: string) =>
    POST(
      new Request("http://app.test/api/cron/nudges", {
        method: "POST",
        headers: authorization ? { authorization } : {},
      }),
    );

  it("requires the bearer secret", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong")).status).toBe(401);
    expect((await call(SECRET)).status).toBe(401);
    expect(sendPush).not.toHaveBeenCalled();
    expect((await call(`Bearer ${SECRET}`)).status).toBe(200);
  });

  it("stays closed when no secret is configured", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(503);
  });
});

describe("nudge dispatch", () => {
  it("reminds the owner about an overdue relative, once a day", async () => {
    expect(await run()).toMatchObject({ checked: 2, sent: 1, failed: 0 });
    expect(sendPush).toHaveBeenCalledTimes(1);
    expect(sendPush.mock.calls[0]![1]).toMatchObject({ memberId: MEMBER });
    expect(admin.tables.scheduled_nudges).toMatchObject([{ member_id: MEMBER, status: "sent" }]);

    expect(await run()).toMatchObject({ sent: 0 });
    expect(sendPush).toHaveBeenCalledTimes(1);
  });

  it("stays quiet during the relative's quiet hours", async () => {
    Object.assign(admin.tables.family_members![0]!, noonIsQuiet);
    expect(await run()).toMatchObject({ sent: 0 });
    expect(sendPush).not.toHaveBeenCalled();
  });

  it("stays quiet during the recipient's quiet hours", async () => {
    Object.assign(admin.tables.family_members![1]!, noonIsQuiet);
    await run();
    expect(sendPush).not.toHaveBeenCalled();
    expect(admin.tables.scheduled_nudges).toHaveLength(0);
  });

  it("does not remind a relative to call themselves", async () => {
    admin.tables.family_members![0]!.user_id = RELATIVE;
    admin.tables.push_subscriptions!.push({ id: "s2", user_id: RELATIVE, endpoint: "e2" });
    await run();
    expect(sendPush.mock.calls.map(([target]) => (target as { id: string }).id)).toEqual(["s1"]);
  });

  it("drops an expired subscription and records the failure", async () => {
    sendPush.mockResolvedValue("gone");
    expect(await run()).toMatchObject({ sent: 0, failed: 1 });
    expect(admin.tables.push_subscriptions).toHaveLength(0);
    expect(admin.tables.scheduled_nudges).toMatchObject([{ status: "failed" }]);
  });
});

describe("audio retention", () => {
  it("removes expired recordings from the family's own folder only", async () => {
    admin.files.set(`${FAMILY}/old.webm`, new Uint8Array(1));
    admin.files.set(`${FAMILY}/new.webm`, new Uint8Array(1));
    admin.files.set("another-family/theirs.webm", new Uint8Array(1));
    admin.tables.interactions!.push(
      {
        id: "i1",
        family_id: FAMILY,
        source_audio_path: `${FAMILY}/old.webm`,
        translated_audio_path: "another-family/theirs.webm",
        transcript_raw: "kept",
        retention_expires_at: "2026-03-01T00:00:00Z",
      },
      {
        id: "i2",
        family_id: FAMILY,
        source_audio_path: `${FAMILY}/new.webm`,
        translated_audio_path: null,
        retention_expires_at: "2026-04-01T00:00:00Z",
      },
    );

    expect(await purgeExpiredAudio(admin.client as unknown as Admin, NOW)).toBe(1);
    expect([...admin.files.keys()].sort()).toEqual(
      [`${FAMILY}/new.webm`, "another-family/theirs.webm"].sort(),
    );
    expect(admin.tables.interactions![0]).toMatchObject({
      source_audio_path: null,
      translated_audio_path: null,
      transcript_raw: "kept",
    });
    expect(admin.tables.interactions![1]!.source_audio_path).toBe(`${FAMILY}/new.webm`);
  });
});
