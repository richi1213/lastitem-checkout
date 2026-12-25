import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

if (existsSync(".env")) process.loadEnvFile();

const port = 3100;
const baseURL = `http://localhost:${port}`;

// Runs against the production build: `pnpm build` first.
export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/support/prepare-e2e-database.ts",
  // Files share one database.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: { baseURL, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "node .next/standalone/server.js",
    url: baseURL,
    env: {
      PORT: String(port),
      HOSTNAME: "localhost",
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "",
    },
  },
});
