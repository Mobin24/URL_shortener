import { existsSync } from "node:fs";
import { defineConfig } from "vitest/config";

// Variables already set, as in CI, win over the file.
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  test: { include: ["test/**/*.test.ts"] },
});
