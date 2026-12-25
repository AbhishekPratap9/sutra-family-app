import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const url = process.env.NEXT_PUBLIC_LIVEKIT_URL ?? process.env.LIVEKIT_URL;
const ready = Boolean(url && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET);

describe.skipIf(!ready)("live LiveKit credentials", () => {
  it("accepts a token minted the way the app mints it", async () => {
    // Imported late: the public env module reads variables when first loaded.
    const { mintToken } = await import("@/lib/livekit");
    const id = "00000000-0000-4000-8000-000000000000";
    const { token, serverUrl } = await mintToken({
      familyId: id,
      roomId: id,
      identity: "contract-check",
      name: "Contract check",
    });
    const response = await fetch(`${serverUrl.replace(/^ws/, "http")}/rtc/validate`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(20_000),
    });
    expect(response.status, await response.text()).toBe(200);
  });
});
