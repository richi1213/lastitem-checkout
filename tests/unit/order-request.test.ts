import { expect, test } from "vitest";
import { orderRequestSchema } from "@/order-request";

const KEY = "0b8f3f0e-3c1c-4f0e-9d57-0a2f6f1f7a11";

function line(productId: number, quantity: unknown) {
  return { productId, quantity };
}

function lines(count: number) {
  return Array.from({ length: count }, (_, i) => line(i + 1, 1));
}

function order(overrides: Record<string, unknown> = {}) {
  return {
    idempotencyKey: KEY,
    expectedTotal: 5997,
    lines: [line(1, 3)],
    ...overrides,
  };
}

function accepts(body: unknown) {
  return orderRequestSchema.safeParse(body).success;
}

test("accepts a key, the total the buyer saw, and product IDs with quantities", () => {
  expect(orderRequestSchema.parse(order())).toEqual(order());
});

test.each([1, 50])("accepts %i lines", (count) => {
  expect(accepts(order({ lines: lines(count) }))).toBe(true);
});

test.each([0, 51])("rejects %i lines", (count) => {
  expect(accepts(order({ lines: lines(count) }))).toBe(false);
});

test.each([
  ["next to each other", [line(1, 2), line(1, 3)]],
  ["apart", [line(1, 2), line(2, 1), line(1, 2)]],
])("rejects the same product twice, %s", (_, repeated) => {
  expect(accepts(order({ lines: repeated }))).toBe(false);
});

test.each([1, 10])("accepts a quantity of %i", (quantity) => {
  expect(accepts(order({ lines: [line(1, quantity)] }))).toBe(true);
});

test.each([0, 11, -1, 1.5, "2"])("rejects a quantity of %j", (quantity) => {
  expect(accepts(order({ lines: [line(1, quantity)] }))).toBe(false);
});

// Above 2147483647 the database lookup itself would fail.
test.each([0, -1, 1.5, "1", 2147483648])(
  "rejects a product ID of %j",
  (productId) => {
    expect(accepts(order({ lines: [{ productId, quantity: 1 }] }))).toBe(false);
  },
);

test.each([
  ["text that is not a UUID", "not-a-uuid"],
  ["empty text", ""],
  ["a number", 42],
  ["null", null],
])("rejects a key that is %s", (_, idempotencyKey) => {
  expect(accepts(order({ idempotencyKey }))).toBe(false);
});

test.each(["idempotencyKey", "expectedTotal", "lines"])(
  "rejects a request without %s",
  (field) => {
    expect(accepts(order({ [field]: undefined }))).toBe(false);
  },
);

test.each([
  ["product ID", { quantity: 1 }],
  ["quantity", { productId: 1 }],
])("rejects a line without a %s", (_, incomplete) => {
  expect(accepts(order({ lines: [incomplete] }))).toBe(false);
});

// A cart whose products have all disappeared has this total (CART-7).
test("accepts an expected total of 0", () => {
  expect(accepts(order({ expectedTotal: 0 }))).toBe(true);
});

test.each([-1, 19.99])("rejects an expected total of %d", (expectedTotal) => {
  expect(accepts(order({ expectedTotal }))).toBe(false);
});

test.each<[string, Record<string, unknown>]>([
  ["a unit price on a line", { lines: [{ ...line(1, 3), unitPrice: 1 }] }],
  ["a price on a line", { lines: [{ ...line(1, 3), price: 1 }] }],
  ["a name on a line", { lines: [{ ...line(1, 3), name: "Mug" }] }],
  [
    "a product name on a line",
    { lines: [{ ...line(1, 3), productName: "M" }] },
  ],
  ["a total of its own", { total: 1 }],
  ["a price list", { prices: { 1: 1 } }],
])("rejects a request that carries %s", (_, extra) => {
  expect(accepts(order(extra))).toBe(false);
});
