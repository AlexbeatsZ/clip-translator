import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  outputDir: "./test-results",
  use: { baseURL: "http://127.0.0.1:1420", channel: "chrome", viewport: { width: 420, height: 680 } },
  webServer: { command: "pnpm dev --host 127.0.0.1", url: "http://127.0.0.1:1420", reuseExistingServer: !process.env.CI },
});
