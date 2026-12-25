import { sql } from "drizzle-orm";
import type { Database } from "./client";

export async function isDatabaseReachable(db: Database): Promise<boolean> {
  try {
    await db.execute(sql`select 1`);
    return true;
  } catch (error) {
    // Drizzle wraps the driver error, which holds the useful part.
    const cause = error instanceof Error ? (error.cause ?? error) : error;
    console.error(
      JSON.stringify({
        level: "error",
        event: "health.database_unreachable",
        message: String(cause),
      }),
    );
    return false;
  }
}
