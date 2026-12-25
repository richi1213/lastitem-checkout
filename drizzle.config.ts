import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";
import { getEnv } from "./src/env";

if (existsSync(".env")) process.loadEnvFile();

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: getEnv().DATABASE_URL },
});
