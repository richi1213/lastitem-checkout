// `pnpm db:seed`, and part of the Compose `migrate` job.
import { existsSync } from "node:fs";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import * as schema from "../src/db/schema.ts";
import { seedProducts } from "../src/db/seed.ts";
import { getEnv } from "../src/env.ts";

if (existsSync(".env")) process.loadEnvFile();

const client = new Client({ connectionString: getEnv().DATABASE_URL });
await client.connect();
try {
  await seedProducts(drizzle(client, { schema }));
} finally {
  await client.end();
}
