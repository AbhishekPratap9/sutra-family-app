import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "../helpers/fake-supabase";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

let fake: ReturnType<typeof createFakeSupabase>;
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => fake.client }));
vi.mock("@/lib/env.public", () => ({ publicEnv: {}, isSupabaseConfigured: () => true }));

import { POST } from "@/app/api/account/purge/route";

const purge = (body: unknown, headers = {}) =>
  POST(
    new Request("http://app.test/api/account/purge", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { host: "app.test", "content-type": "application/json", ...headers },
    }),
  );

beforeEach(() => {
  fake = createFakeSupabase({
    userId: USER,
    tables: {
      families: [
        { id: "fam-mine", created_by: USER },
        { id: "fam-theirs", created_by: OTHER },
      ],
      push_subscriptions: [{ user_id: USER }, { user_id: OTHER }],
    },
  });
  // More than one page, including objects no row points to.
  for (let i = 0; i < 150; i += 1) fake.files.set(`fam-mine/${i}.webm`, new Uint8Array(1));
  fake.files.set("fam-theirs/keep.webm", new Uint8Array(1));
});

describe("POST /api/account/purge", () => {
  it("deletes only the families the caller created, with all their audio", async () => {
    const response = await purge({ confirm: "DELETE" });
    expect(await response.json()).toEqual({ ok: true, families: 1, audioFiles: 150 });
    expect([...fake.files.keys()]).toEqual(["fam-theirs/keep.webm"]);
    expect(fake.tables.families).toEqual([{ id: "fam-theirs", created_by: OTHER }]);
    expect(fake.tables.push_subscriptions).toEqual([{ user_id: OTHER }]);
  });

  it.each([
    ["no confirmation", {}, {}, 400],
    ["the wrong word", { confirm: "delete" }, {}, 400],
    ["another origin", { confirm: "DELETE" }, { origin: "https://evil.test" }, 403],
  ])("deletes nothing with %s", async (_name, body, headers, status) => {
    expect((await purge(body, headers)).status).toBe(status);
    expect(fake.tables.families).toHaveLength(2);
    expect(fake.files.size).toBe(151);
  });

  it("requires a session", async () => {
    fake = createFakeSupabase({ userId: null });
    expect((await purge({ confirm: "DELETE" })).status).toBe(401);
  });
});
