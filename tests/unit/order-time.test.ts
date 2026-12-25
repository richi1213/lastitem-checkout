import { expect, test, vi } from "vitest";
import { formatOrderTime } from "@/order-time";

// Set before the import, so that using the machine's zone cannot pass by luck.
vi.hoisted(() => {
  process.env.TZ = "America/New_York";
});

// ICU versions differ in separators, so only the parts are checked.
test("shows the Tbilisi day, month, year and time, not the machine's", () => {
  const text = formatOrderTime(new Date("2026-01-01T21:30:00Z"));

  expect(text).toMatch(/\b0?2\b/);
  expect(text).toContain("January");
  expect(text).toContain("2026");
  expect(text).toContain("01:30");
});

test("uses the 24-hour clock", () => {
  const text = formatOrderTime(new Date("2026-07-15T10:05:00Z"));

  expect(text).toContain("14:05");
  expect(text).not.toMatch(/[ap]\.?m\b/i);
});

test("labels the time as Tbilisi time", () => {
  expect(formatOrderTime(new Date("2026-07-15T10:05:00Z"))).toContain(
    "Tbilisi time",
  );
});
