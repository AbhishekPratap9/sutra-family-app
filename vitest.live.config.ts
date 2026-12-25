import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/** Calls the real Sarvam API and spends credits. Run with `npm run test:live`. */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)),
    },
  },
  test: {
    include: ["tests/live/**/*.live.test.ts"],
    environment: "node",
    testTimeout: 120_000,
    fileParallelism: false,
  },
});
