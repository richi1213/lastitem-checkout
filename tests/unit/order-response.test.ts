import { expect, test } from "vitest";
import { parseOrderResponse } from "@/order-response";

const ORDER_ID = "3d6f0a8e-2b1c-4d5e-9f70-1a2b3c4d5e6f";

test("reads a created or repeated order as its ID", () => {
  expect(parseOrderResponse({ orderId: ORDER_ID })).toEqual({
    orderId: ORDER_ID,
  });
});

test("reads key_already_used with the existing order's ID", () => {
  const body = { error: "key_already_used", orderId: ORDER_ID };

  expect(parseOrderResponse(body)).toEqual(body);
});

test.each([
  ["invalid_request", {}],
  ["items_unavailable", { items: [{ productId: 1, available: 0 }] }],
  ["price_changed", { total: 6297 }],
  ["internal_error", {}],
])("reads %s as the error alone", (error, extra) => {
  expect(parseOrderResponse({ error, ...extra })).toStrictEqual({ error });
});

test.each<[string, unknown]>([
  ["null", null],
  ["an HTML page", "<!DOCTYPE html><html><body>Bad gateway</body></html>"],
  ["an empty object", {}],
  ["an unknown error code", { error: "teapot" }],
  [
    "an unknown error code with an order ID",
    { error: "teapot", orderId: ORDER_ID },
  ],
  ["key_already_used without an order ID", { error: "key_already_used" }],
  [
    "key_already_used with a malformed order ID",
    { error: "key_already_used", orderId: "not-a-uuid" },
  ],
  ["an order ID that is a number", { orderId: 42 }],
  ["an empty order ID", { orderId: "" }],
  ["an order ID that is not a UUID", { orderId: "../cart" }],
])("does not recognise %s", (_, body) => {
  expect(parseOrderResponse(body)).toBeNull();
});
