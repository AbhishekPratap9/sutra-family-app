import { defineConfig, devices } from "@playwright/test";
import fixtures from "./tests/e2e/fixtures.json" with { type: "json" };

const baseURL = `http://localhost:${fixtures.appPort}`;
// Windows already has Edge, so nothing needs downloading there. Elsewhere run
// `npx playwright install chromium` once. E2E_CHANNEL overrides the choice.
const channel = process.env.E2E_CHANNEL ?? (process.platform === "win32" ? "msedge" : undefined);

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  // One server with in-memory data: run in order.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: { baseURL, ...devices["Pixel 7"], channel, trace: "retain-on-failure" },
  webServer: {
    command: "node tests/e2e/serve.mjs",
    url: `${baseURL}/api/health`,
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
