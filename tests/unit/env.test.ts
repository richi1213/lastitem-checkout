import { afterEach, expect, test, vi } from "vitest";
import { getEnv } from "@/env";

afterEach(() => vi.unstubAllEnvs());

test("accepts a Postgres connection string", () => {
  vi.stubEnv("DATABASE_URL", "postgresql://user:pass@localhost:5432/shop");
  expect(getEnv().DATABASE_URL).toContain("/shop");
});

test.each([undefined, "", "not-a-url", "mysql://localhost/shop"])(
  "rejects DATABASE_URL=%s",
  (value) => {
    vi.stubEnv("DATABASE_URL", value);
    expect(() => getEnv()).toThrow(/DATABASE_URL/);
  },
);
