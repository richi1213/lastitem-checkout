import { expect, test } from "vitest";
import { formatPrice } from "@/money";

test.each([
  [1999, "₾19.99"],
  [125000, "₾1,250.00"],
])("shows %i tetri as %s: symbol first, two decimals", (tetri, text) => {
  expect(formatPrice(tetri)).toBe(text);
});

test.each([
  [0, "₾0.00"],
  [1, "₾0.01"],
  [99, "₾0.99"],
])("shows %i tetri, below 1 lari, as %s", (tetri, text) => {
  expect(formatPrice(tetri)).toBe(text);
});

test.each([
  [5, "₾0.05"],
  [50, "₾0.50"],
  [100, "₾1.00"],
  [105, "₾1.05"],
  [1990, "₾19.90"],
])("always shows two decimals: %i tetri is %s", (tetri, text) => {
  expect(formatPrice(tetri)).toBe(text);
});

test.each([
  [99999, "₾999.99"],
  [100000, "₾1,000.00"],
  [100000000, "₾1,000,000.00"],
  [123456789, "₾1,234,567.89"],
])("separates thousands with commas: %i tetri is %s", (tetri, text) => {
  expect(formatPrice(tetri)).toBe(text);
});
