import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

if (existsSync(".env")) process.loadEnvFile(".env");

const origin = "http://localhost:3011";

export default defineConfig({
  testDir: "e2e",
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: origin, trace: "retain-on-failure" },
  // The installed Google Chrome, which GitHub's runners have too.
  projects: [
    {
      name: "chrome",
      use: { ...devices["Desktop Chrome"], channel: "chrome" },
    },
  ],
  webServer: {
    command: "node e2e/serve.ts",
    url: `${origin}/readyz`,
    env: { BASE_URL: origin, PORT: "3011", LOG_LEVEL: "warn" },
    // Long enough to drop the temporary database.
    gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
  },
});
