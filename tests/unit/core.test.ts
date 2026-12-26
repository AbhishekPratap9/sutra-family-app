import { describe, expect, it } from "vitest";
import { cadenceStatus } from "@/lib/cadence";
import { DEMO_RELATIVES } from "@/lib/demo";
import { PrismFlagsSchema, SummarySchema } from "@/lib/intelligence";
import { safeNextPath } from "@/lib/safe-redirect";
import { ALL_VOICES, resolveSpeaker } from "@/lib/sarvam/voices";
import { isWithinQuietHours } from "@/lib/security/sanitize";
import { createMemberSchema, updateMemberSchema } from "@/lib/validation/member";

describe("cadence", () => {
  const now = new Date("2026-03-10T12:00:00Z");

  it("marks a member overdue once the window has passed", () => {
    const status = cadenceStatus(
      { last_contact_at: "2026-03-05T12:00:00Z", created_at: "2026-01-01T00:00:00Z", cadence_days: 3 },
      now,
    );
    expect(status).toMatchObject({ daysSinceContact: 5, overdue: true, dueInDays: 0 });
  });

  it("counts from creation when there has been no contact", () => {
    const status = cadenceStatus(
      { last_contact_at: null, created_at: "2026-03-09T12:00:00Z", cadence_days: 4 },
      now,
    );
    expect(status).toMatchObject({ daysSinceContact: null, overdue: false, dueInDays: 3 });
    expect(status.progress).toBeCloseTo(0.25);
  });
});

describe("quiet hours", () => {
  const member = {
    timezone: "Asia/Kolkata",
    quiet_hours_start: "22:00:00",
    quiet_hours_end: "07:30:00",
  };

  it("handles a window that wraps midnight, in the member's time zone", () => {
    // 17:00 UTC is 22:30 in India; 01:59 UTC is 07:29; 02:00 UTC is 07:30.
    expect(isWithinQuietHours(new Date("2026-03-10T17:00:00Z"), member)).toBe(true);
    expect(isWithinQuietHours(new Date("2026-03-10T01:59:00Z"), member)).toBe(true);
    expect(isWithinQuietHours(new Date("2026-03-10T02:00:00Z"), member)).toBe(false);
  });

  it("errs on the side of quiet for an unknown time zone", () => {
    expect(isWithinQuietHours(new Date(), { ...member, timezone: "Mars/Olympus" })).toBe(true);
  });
});

describe("safeNextPath", () => {
  it("only allows same-site relative paths", () => {
    expect(safeNextPath("/dashboard?demo=1")).toBe("/dashboard?demo=1");
    for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "", null]) {
      expect(safeNextPath(bad)).toBe("/dashboard");
    }
  });
});

describe("member validation", () => {
  it("does not inject defaults into a partial update", () => {
    expect(updateMemberSchema.parse({ cadence_days: 5 })).toEqual({ cadence_days: 5 });
  });

  it("rejects consent timestamps and account links from input", () => {
    expect(() => updateMemberSchema.parse({ ai_call_consent_at: "2026-01-01" })).toThrow();
    expect(() => updateMemberSchema.parse({ user_id: "abc" })).toThrow();
  });

  it("normalises phone numbers and rejects bad ones", () => {
    const base = { display_name: "Test", relation_label: "Aunt" };
    expect(createMemberSchema.parse({ ...base, phone_e164: "" }).phone_e164).toBeNull();
    expect(createMemberSchema.parse({ ...base, phone_e164: "+91 00000-00000" }).phone_e164).toBe(
      "+910000000000",
    );
    expect(() => createMemberSchema.parse({ ...base, phone_e164: "12345" })).toThrow();
  });

  it("accepts an optional email and address, clearing blank ones", () => {
    const base = { display_name: "Test", relation_label: "Aunt" };
    expect(createMemberSchema.parse({ ...base, email: "  ", address: "" })).toMatchObject({
      email: null,
      address: null,
    });
    expect(updateMemberSchema.parse({ email: " a@example.test " })).toEqual({
      email: "a@example.test",
    });
    expect(() => createMemberSchema.parse({ ...base, email: "not-an-email" })).toThrow();
    expect(() => createMemberSchema.parse({ ...base, address: "x".repeat(501) })).toThrow();
  });
});

describe("demo data and voices", () => {
  it("matches the schemas the UI reads", () => {
    expect(DEMO_RELATIVES.map((r) => r.preferred_lang)).toEqual(["hi-IN", "ta-IN", "bn-IN"]);
    for (const relative of DEMO_RELATIVES) {
      expect(() => SummarySchema.parse(relative.sample.summary)).not.toThrow();
      expect(() => PrismFlagsSchema.parse(relative.sample.prism)).not.toThrow();
      expect(ALL_VOICES).toContain(relative.sarvam_voice_speaker);
    }
  });

  it("never gives a language a voice that does not speak it", () => {
    expect(resolveSpeaker("ta-IN", "shubh_enhi_companion")).toBe("vijay_ta_narration");
    expect(resolveSpeaker("hi-IN", "shubh_enhi_companion")).toBe("shubh_enhi_companion");
  });
});
