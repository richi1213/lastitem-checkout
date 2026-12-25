import { expect, test } from "vitest";
import { stockText } from "@/stock";

test("says Out of stock at 0", () => {
  expect(stockText(0)).toBe("Out of stock");
});

test.each([1, 2, 4, 5])("says Only N left from 1 to 5: %i", (stock) => {
  expect(stockText(stock)).toBe(`Only ${stock} left`);
});

test.each([6, 11, 1000])("shows nothing above 5: %i", (stock) => {
  expect(stockText(stock)).toBeNull();
});
