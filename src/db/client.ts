import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getEnv } from "@/env";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;

// Kept on globalThis so hot reloads in development reuse one pool.
const globalForDb = globalThis as typeof globalThis & { db?: Database };

export function createDb(connectionString: string) {
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 3000 });
  // Without a listener, a dropped idle connection crashes the process.
  pool.on("error", (error) => {
    console.error(
      JSON.stringify({
        level: "error",
        event: "db.idle_connection_lost",
        message: error.message,
      }),
    );
  });
  // The pool does not listen while a connection is in use. The query that was
  // running fails and reports the loss, so there is nothing to log here.
  pool.on("connect", (client) => client.on("error", () => {}));
  return drizzle(pool, { schema });
}

export function getDb(): Database {
  globalForDb.db ??= createDb(getEnv().DATABASE_URL);
  return globalForDb.db;
}
