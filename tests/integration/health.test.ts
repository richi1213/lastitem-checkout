import { sql } from "drizzle-orm";
import { expect, test, vi } from "vitest";
import { createDb, getDb } from "@/db/client";
import { isDatabaseReachable } from "@/db/health";

test("runs against the test database", async () => {
  const result = await getDb().execute(sql`select current_database() as name`);
  expect(result.rows[0].name).toMatch(/_test$/);
});

test("reports a reachable database", async () => {
  expect(await isDatabaseReachable(getDb())).toBe(true);
});

test("reports an unreachable database and logs why", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const db = createDb("postgresql://shop:shop@localhost:1/shop_test");

  expect(await isDatabaseReachable(db)).toBe(false);
  expect(log.mock.calls[0][0]).toContain("health.database_unreachable");
});
