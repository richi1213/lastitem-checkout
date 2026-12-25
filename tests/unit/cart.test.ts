import { expect, test } from "vitest";
import {
  addUnit,
  changeQuantity,
  countUnits,
  emptyCart,
  limitReason,
  parseCart,
  priceCart,
  removeLine,
  type Cart,
} from "@/cart";

const KEY = "9f1c2e4a-7b3d-4c8e-a1f0-5d6b7c8e9f01";
const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function line(productId: number, quantity: number) {
  return { productId, quantity };
}

function cartWith(...lines: Cart["lines"]): Cart {
  return { idempotencyKey: KEY, orderUnconfirmed: false, lines };
}

function product(id: number, price: number, stock = 10) {
  return { id, name: `Product ${id}`, price, stock };
}

function frozen(cart: Cart): Cart {
  cart.lines.forEach((each) => Object.freeze(each));
  Object.freeze(cart.lines);
  return Object.freeze(cart);
}

function stored(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    idempotencyKey: KEY,
    orderUnconfirmed: true,
    lines: [line(1, 2)],
    ...overrides,
  });
}

test("the empty cart has no lines, no key and no unconfirmed order", () => {
  expect(emptyCart).toEqual({
    idempotencyKey: null,
    orderUnconfirmed: false,
    lines: [],
  });
});

test("adding puts one unit of the product in the cart", () => {
  expect(addUnit(emptyCart, 7).lines).toEqual([line(7, 1)]);
});

test("adding a product already in the cart raises its quantity by one", () => {
  expect(addUnit(cartWith(line(7, 2)), 7).lines).toEqual([line(7, 3)]);
});

test("adding another product keeps the lines already there", () => {
  const { lines } = addUnit(cartWith(line(7, 2)), 8);

  expect(lines).toHaveLength(2);
  expect(lines).toEqual(expect.arrayContaining([line(7, 2), line(8, 1)]));
});

test("adding does not take a quantity above 10", () => {
  expect(addUnit(cartWith(line(7, 10)), 7).lines).toEqual([line(7, 10)]);
});

test.each([
  [1, 1, 2],
  [5, -1, 4],
  [9, 1, 10],
  [2, -1, 1],
] as const)("a quantity of %i changed by %i is %i", (from, change, to) => {
  const cart = changeQuantity(cartWith(line(7, from), line(8, 3)), 7, change);

  expect(cart.lines).toEqual([line(7, to), line(8, 3)]);
});

test.each([
  [10, 1],
  [1, -1],
] as const)(
  "a quantity stays within 1 to 10: %i changed by %i does not change",
  (quantity, change) => {
    const cart = changeQuantity(cartWith(line(7, quantity)), 7, change);

    expect(cart.lines).toEqual([line(7, quantity)]);
  },
);

test("removing deletes the whole line and no other", () => {
  const cart = removeLine(cartWith(line(7, 4), line(8, 3)), 7);

  expect(cart.lines).toEqual([line(8, 3)]);
});

test.each([
  ["adding", (cart: Cart) => addUnit(cart, 7)],
  ["changing a quantity", (cart: Cart) => changeQuantity(cart, 7, 1)],
  ["removing a line", (cart: Cart) => removeLine(cart, 7)],
])("%s returns a new cart and leaves the input alone", (_, apply) => {
  const input = frozen(cartWith(line(7, 2)));

  expect(apply(input)).not.toBe(input);
  expect(input).toEqual(cartWith(line(7, 2)));
});

test("adding to the empty cart does not change the empty cart", () => {
  addUnit(emptyCart, 7);

  expect(emptyCart).toEqual({
    idempotencyKey: null,
    orderUnconfirmed: false,
    lines: [],
  });
});

test("the first item added to a cart creates a random UUID key", () => {
  const first = addUnit(emptyCart, 7).idempotencyKey;
  const second = addUnit(emptyCart, 7).idempotencyKey;

  expect(first).toMatch(UUID_V4);
  expect(second).toMatch(UUID_V4);
  expect(second).not.toBe(first);
});

test.each([
  ["adding more", (cart: Cart) => addUnit(cart, 8)],
  ["a quantity change", (cart: Cart) => changeQuantity(cart, 7, 1)],
  ["emptying the cart", (cart: Cart) => removeLine(cart, 7)],
  ["a reload", (cart: Cart) => parseCart(JSON.stringify(cart))],
])("the key survives %s", (_, apply) => {
  expect(apply(cartWith(line(7, 2))).idempotencyKey).toBe(KEY);
});

test("adding to an emptied cart keeps its key", () => {
  const emptied = removeLine(cartWith(line(7, 1)), 7);

  expect(addUnit(emptied, 8).idempotencyKey).toBe(KEY);
});

test("a cart holds at most 50 lines, as an order does", () => {
  const full = cartWith(
    ...Array.from({ length: 50 }, (_, i) => line(i + 1, 1)),
  );

  expect(addUnit(full, 51)).toEqual(full);
  expect(addUnit(full, 50).lines[49]).toEqual(line(50, 2));
});

test("counts every unit, not the lines", () => {
  expect(countUnits(cartWith(line(7, 2), line(8, 3)))).toBe(5);
});

test("counts no units in an empty cart", () => {
  expect(countUnits(emptyCart)).toBe(0);
});

test("nothing stored is an empty cart", () => {
  expect(parseCart(null)).toEqual(emptyCart);
});

test.each<[string, Cart]>([
  ["with lines at 1 and 10", cartWith(line(7, 1), line(8, 10))],
  [
    "with an unconfirmed order",
    { ...cartWith(line(7, 2)), orderUnconfirmed: true },
  ],
  ["that was emptied", cartWith()],
  ["that was never used", emptyCart],
])("a valid stored cart %s is read as stored", (_, cart) => {
  expect(parseCart(JSON.stringify(cart))).toEqual(cart);
});

test.each([
  ["empty text", ""],
  ["broken JSON", stored().slice(0, -1)],
  ["null", "null"],
  ["a number", "5"],
  ["a string", '"cart"'],
  ["an array", "[]"],
  ["an empty object", "{}"],
  ["lines that are not an array", stored({ lines: {} })],
  ["no lines field", stored({ lines: undefined })],
  ["a line that is null", stored({ lines: [null] })],
  [
    "a product ID as text",
    stored({ lines: [{ productId: "1", quantity: 2 }] }),
  ],
  ["a product ID of 0", stored({ lines: [line(0, 2)] })],
  ["a fractional product ID", stored({ lines: [line(1.5, 2)] })],
  [
    "a product ID beyond a Postgres integer",
    stored({ lines: [line(3000000000, 2)] }),
  ],
  [
    "more lines than an order can have",
    stored({ lines: Array.from({ length: 51 }, (_, i) => line(i + 1, 1)) }),
  ],
  ["a quantity as text", stored({ lines: [{ productId: 1, quantity: "2" }] })],
  ["a line without a quantity", stored({ lines: [{ productId: 1 }] })],
  ["a quantity of 0", stored({ lines: [line(1, 0)] })],
  ["a quantity of 11", stored({ lines: [line(1, 11)] })],
  ["a quantity of 1.5", stored({ lines: [line(1, 1.5)] })],
  ["the same product twice", stored({ lines: [line(1, 2), line(1, 3)] })],
  [
    "one bad line among good ones",
    stored({ lines: [line(1, 2), line(2, 11), line(3, 1)] }),
  ],
  ["a malformed key", stored({ idempotencyKey: "not-a-uuid" })],
  ["a key that is a number", stored({ idempotencyKey: 42 })],
  ["lines without a key", stored({ idempotencyKey: null })],
  ["an unconfirmed flag as text", stored({ orderUnconfirmed: "true" })],
  ["no unconfirmed flag", stored({ orderUnconfirmed: undefined })],
])(
  "an invalid stored cart is replaced by an empty one with a new key: %s",
  (_, text) => {
    const cart = parseCart(text);

    expect(cart.lines).toEqual([]);
    expect(cart.orderUnconfirmed).toBe(false);
    expect(cart.idempotencyKey).not.toBe(KEY);

    const next = addUnit(cart, 7);
    expect(next.lines).toEqual([line(7, 1)]);
    expect(next.idempotencyKey).toMatch(UUID_V4);
    expect(next.idempotencyKey).not.toBe(KEY);
  },
);

test.each([
  [0, 5],
  [1, 2],
  [9, 11],
  [9, 1000],
])("gives no limit reason below both limits: %i of %i", (quantity, stock) => {
  expect(limitReason(quantity, stock)).toBeNull();
});

test.each([
  [1, 1],
  [3, 3],
  [9, 9],
  [3, 2],
])(
  "says Only N in stock when the cart holds all the stock: %i of %i",
  (quantity, stock) => {
    expect(limitReason(quantity, stock)).toBe(`Only ${stock} in stock`);
  },
);

test.each([11, 1000])(
  "says Maximum 10 per order at 10 units with %i in stock",
  (stock) => {
    expect(limitReason(10, stock)).toBe("Maximum 10 per order");
  },
);

test.each([10, 7])(
  "shows the stock message when both limits apply: 10 of %i",
  (stock) => {
    expect(limitReason(10, stock)).toBe(`Only ${stock} in stock`);
  },
);

test.each([0, 2])(
  "gives no limit reason at stock 0, with %i in the cart",
  (quantity) => {
    expect(limitReason(quantity, 0)).toBeNull();
  },
);

test("prices each line in whole tetri and totals the subtotals", () => {
  const priced = priceCart(
    [line(1, 3), line(2, 2), line(3, 1)],
    [product(1, 1999), product(2, 4550), product(3, 125000)],
  );

  expect(priced.lines.map((each) => each.subtotal)).toEqual([
    5997, 9100, 125000,
  ]);
  expect(priced.total).toBe(140097);
});

test("returns each line with its product and no problem", () => {
  expect(priceCart([line(1, 3)], [product(1, 1999)]).lines).toEqual([
    {
      productId: 1,
      quantity: 3,
      product: product(1, 1999),
      subtotal: 5997,
      problem: null,
    },
  ]);
});

test("keeps the cart's line order, not the products' order", () => {
  const priced = priceCart(
    [line(2, 1), line(3, 1), line(1, 1)],
    [product(1, 100), product(2, 200), product(3, 300)],
  );

  expect(priced.lines.map((each) => each.productId)).toEqual([2, 3, 1]);
});

test("an empty cart totals 0", () => {
  expect(priceCart([], [])).toEqual({ lines: [], total: 0 });
});

test.each([
  [10, 7, "Only 7 left"],
  [3, 2, "Only 2 left"],
  [2, 1, "Only 1 left"],
  [2, 0, "Out of stock"],
])(
  "flags %i units with %i in stock as %s, keeping quantity and total",
  (quantity, stock, problem) => {
    const priced = priceCart([line(1, quantity)], [product(1, 500, stock)]);

    expect(priced.lines[0]).toMatchObject({
      quantity,
      problem,
      subtotal: 500 * quantity,
    });
    expect(priced.total).toBe(500 * quantity);
  },
);

test("does not flag a line that asks for exactly the stock", () => {
  const priced = priceCart([line(1, 3)], [product(1, 500, 3)]);

  expect(priced.lines[0].problem).toBeNull();
});

test("a product that no longer exists is flagged and not counted", () => {
  const priced = priceCart([line(1, 2), line(99, 3)], [product(1, 500)]);

  expect(priced.lines[1]).toEqual({
    productId: 99,
    quantity: 3,
    product: null,
    subtotal: null,
    problem: "No longer available",
  });
  expect(priced.total).toBe(1000);
});
