import { expect, test as base } from "@playwright/test";
import fixtures from "./fixtures.json" with { type: "json" };

const { appPort, stubPort, memberId, userId, userEmail, accessToken } = fixtures;

/** Fails any test whose page throws or trips the Content Security Policy. */
const test = base.extend<{ cleanPage: void }>({
  cleanPage: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      page.on("console", (message) => {
        if (/content security policy|hydrat/i.test(message.text())) problems.push(message.text());
      });
      await use();
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

test.describe("signed out", () => {
  test("landing page leads to sign-in, with security headers", async ({ page }) => {
    const response = await page.goto("/");
    expect(response!.headers()).toMatchObject({
      "x-frame-options": "DENY",
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
    });
    expect(response!.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");

    await page.getByRole("link", { name: "Try the demo family" }).click();
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard%3Fdemo%3D1$/);
    await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible();
  });

  for (const path of ["/dashboard", "/dashboard/checkin", "/dashboard/settings"]) {
    test(`${path} redirects to sign-in`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(`/login?next=${encodeURIComponent(path)}`);
    });
  }

  test("protected APIs refuse anonymous and unsigned requests", async ({ request }) => {
    expect((await request.get("/api/family")).status()).toBe(401);
    for (const path of ["account/purge", "calls/agent-checkin", "push/subscribe"]) {
      const response = await request.post(`/api/${path}`, { data: {} });
      expect(response.status(), path).toBe(401);
    }
    for (const path of ["cron/nudges", "webhooks/sarvam", "webhooks/livekit"]) {
      const response = await request.post(`/api/${path}`, { data: {} });
      // LiveKit has no keys here, so it reports "not configured" instead.
      expect([401, 503], path).toContain(response.status());
    }
  });

  test("cron accepts the right secret", async ({ request }) => {
    const response = await request.post("/api/cron/nudges", {
      headers: { authorization: `Bearer ${fixtures.cronSecret}` },
    });
    expect(response.status()).toBe(200);
    expect(await response.json()).toMatchObject({ checked: 2, sent: 0 });
  });

  test("a relative's invite page asks for consent before joining", async ({ page }) => {
    await page.goto("/join#not-a-real-invite");
    await expect(page.getByText("This call is recorded and turned into text.")).toBeVisible();
    await page.getByRole("button", { name: "I agree, join the call" }).click();
    // The made-up link is refused by the server.
    await expect(page.getByText(/link has expired|not configured/)).toBeVisible();
  });

  test("serves an installable PWA", async ({ request }) => {
    const manifest = await (await request.get("/manifest.json")).json();
    expect(manifest).toMatchObject({ display: "standalone", start_url: "/dashboard" });
    for (const icon of manifest.icons) {
      const response = await request.get(icon.src);
      expect(response.headers()["content-type"], icon.src).toBe("image/png");
    }
    const worker = await request.get("/sw.js");
    expect(worker.headers()["cache-control"]).toContain("no-store");
    expect(await worker.text()).toContain("showNotification");
  });
});

test.describe("signed in", () => {
  test.beforeEach(async ({ context, request }) => {
    await request.get(`http://127.0.0.1:${stubPort}/__reset`);
    const session = {
      access_token: accessToken,
      refresh_token: "smoke-refresh",
      token_type: "bearer",
      expires_in: 3600,
      expires_at: 4102444800,
      user: { id: userId, email: userEmail, aud: "authenticated", role: "authenticated" },
    };
    await context.addCookies([
      {
        // @supabase/ssr names the cookie after the first label of the API host.
        name: "sb-127-auth-token",
        value: `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`,
        url: `http://localhost:${appPort}`,
      },
    ]);
  });

  test("dashboard and relative page show the family", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "My family", exact: true })).toBeVisible();
    await expect(page.getByText("Amma").first()).toBeVisible();

    await page.goto(`/dashboard/family/${memberId}`);
    await expect(page.getByRole("heading", { name: "Amma", exact: true })).toBeVisible();
    await expect(page.getByText("Knee check-up this week")).toBeVisible();
  });

  test("adds a family member with contact details", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("link", { name: "Add family member" }).click();
    await page.getByLabel("Name", { exact: true }).fill("Nani");
    await page.getByLabel("Relation").fill("Grandmother");
    await page.getByLabel("Preferred language").selectOption("ta-IN");
    await page.getByLabel("Phone (optional)").fill("+91 98000 00000");
    await page.getByLabel("Email (optional)").fill("nani@example.test");
    await page.getByLabel("Address (optional)").fill("12 Temple Street\nChennai");
    await page.getByRole("button", { name: "Add family member" }).click();

    await expect(page).toHaveURL("/dashboard");
    await page.getByRole("link", { name: "Nani" }).click();
    await expect(page.getByRole("link", { name: "nani@example.test" })).toBeVisible();
    await expect(page.getByRole("link", { name: "+919800000000" })).toBeVisible();
    await expect(page.locator("dd", { hasText: "12 Temple Street" })).toContainText("Chennai");
  });

  test("calling is voice only and says it is recorded", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("link", { name: "Call" }).first().click();
    await expect(page.getByText("Voice only: your camera is not used.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Start voice call" })).toBeVisible();
  });

  test("check-in page explains when the language service is not set up", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("link", { name: "Check-in" }).click();
    await expect(page.getByLabel("Who is checking in?")).toHaveValue(memberId);
    await expect(page.getByRole("button", { name: /call their phone/i })).toHaveCount(0);

    await page.getByRole("button", { name: "Start check-in here" }).click();
    await expect(page.getByText("This feature is not configured yet.")).toBeVisible();
  });

  test("settings registers the service worker without asking for permission", async ({ page }) => {
    await page.goto("/dashboard/settings");
    await expect(page.getByRole("button", { name: "Turn on reminders" })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: /AI phone check-ins/ })).not.toBeChecked();
    const worker = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return { url: registration.active?.scriptURL, permission: Notification.permission };
    });
    expect(worker.url).toContain("/sw.js");
    expect(worker.permission).not.toBe("granted");
  });

  test("deleting all data needs the typed confirmation", async ({ page }) => {
    await page.goto("/dashboard/settings");
    const button = page.getByRole("button", { name: "Delete all family data" });
    await expect(button).toBeDisabled();
    await page.getByLabel("Type DELETE to confirm").fill("DELETE");
    await button.click();
    await expect(page).toHaveURL("/dashboard");
    await expect(page.getByText("Add your first family member")).toBeVisible();
  });
});
