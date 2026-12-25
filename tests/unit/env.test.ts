import { describe, expect, it, vi } from "vitest";
import { ConfigError, getServerEnv, requireServerEnv } from "@/lib/env";

describe("server env", () => {
  it("treats blank values as unset and defaults PSTN to off", () => {
    vi.stubEnv("SARVAM_API_KEY", "  ");
    vi.stubEnv("ENABLE_PSTN_VOICE_AGENTS", "");
    const env = getServerEnv();
    expect(env.SARVAM_API_KEY).toBeUndefined();
    expect(env.ENABLE_PSTN_VOICE_AGENTS).toBe("false");
  });

  it("names missing variables without leaking any value", () => {
    vi.stubEnv("SARVAM_API_KEY", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "sb_secret_example");
    let caught: unknown;
    try {
      requireServerEnv("SARVAM_API_KEY", "SUPABASE_SERVICE_ROLE_KEY");
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ConfigError);
    expect((caught as ConfigError).missing).toEqual(["SARVAM_API_KEY"]);
    expect((caught as ConfigError).message).not.toContain("sb_secret_example");
  });

  it("rejects a cron secret that is too short", () => {
    vi.stubEnv("CRON_SECRET", "short");
    expect(() => getServerEnv()).toThrow(ConfigError);
  });
});
