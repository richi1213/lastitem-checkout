import { sql } from "drizzle-orm";
import { expect, test } from "vitest";
import { getDb } from "@/db/client";

// Without a listener on the connection, Vitest reports an uncaught exception
// here and the run fails, although the assertions pass.
test("a connection lost during a transaction only fails that transaction", async () => {
  await expect(
    getDb().transaction((tx) =>
      tx.execute(sql`select pg_terminate_backend(pg_backend_pid())`),
    ),
  ).rejects.toThrow();

  const result = await getDb().execute(sql`select 1 as one`);
  expect(result.rows).toEqual([{ one: 1 }]);
});
