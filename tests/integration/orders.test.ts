import { asc, eq, sql } from "drizzle-orm";
import {
  afterEach,
  beforeEach,
  expect,
  test,
  vi,
  type MockInstance,
} from "vitest";
import { POST } from "@/app/api/orders/route";
import { getDb } from "@/db/client";
import { orderItems, orders, products } from "@/db/schema";
import { product, replaceProducts } from "../support/shop";

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ANY_UUID =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const SLOW = 60_000;

let consoleSpies: MockInstance[];

beforeEach(async () => {
  await clearOrders();
  await replaceProducts(getDb(), [
    product(1, "Mug", { price: 1999 }),
    product(2, "Apron", { price: 500 }),
    product(3, "Teapot", { price: 4550 }),
  ]);
  consoleSpies = (["log", "info", "warn", "error"] as const).map((method) => {
    const spy = vi.spyOn(console, method);
    // Warnings and errors still print, to show why a test failed.
    if (method === "log" || method === "info") spy.mockImplementation(() => {});
    return spy;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function clearOrders() {
  await getDb().delete(orderItems);
  await getDb().delete(orders);
}

// The database itself then fails late in the checkout transaction.
async function refuseOrderItems() {
  await getDb().execute(
    sql`alter table order_items add constraint order_items_refused check (false) not valid`,
  );
}

async function allowOrderItems() {
  await getDb().execute(
    sql`alter table order_items drop constraint order_items_refused`,
  );
}

function line(productId: number, quantity: number) {
  return { productId, quantity };
}

function orderBody(
  lines: ReturnType<typeof line>[],
  expectedTotal: number,
  idempotencyKey: string = crypto.randomUUID(),
) {
  return { idempotencyKey, expectedTotal, lines };
}

async function postText(body: string) {
  const response = await POST(
    new Request("http://localhost/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    }),
  );
  return { status: response.status, body: await response.json() };
}

function post(body: unknown) {
  return postText(JSON.stringify(body));
}

async function placeOrder(body: ReturnType<typeof orderBody>): Promise<string> {
  const response = await post(body);
  expect(response.status).toBe(201);
  return response.body.orderId;
}

// SPEC.md does not define the order of the listed items.
function sortItems(response: Awaited<ReturnType<typeof post>>) {
  response.body.items?.sort(
    (a: { productId: number }, b: { productId: number }) =>
      a.productId - b.productId,
  );
  return response;
}

function storedOrders() {
  return getDb().select().from(orders);
}

function storedItems() {
  return getDb().select().from(orderItems).orderBy(asc(orderItems.productId));
}

async function stock() {
  const rows = await getDb().select().from(products);
  return Object.fromEntries(rows.map((row) => [row.id, row.stock]));
}

async function shopState() {
  return {
    orders: await storedOrders(),
    items: await storedItems(),
    stock: await stock(),
  };
}

async function setProduct(
  id: number,
  values: Partial<typeof products.$inferInsert>,
) {
  await getDb().update(products).set(values).where(eq(products.id, id));
}

async function expectNothingOrdered() {
  expect(await storedOrders()).toEqual([]);
  expect(await storedItems()).toEqual([]);
}

function logCalls() {
  return consoleSpies.flatMap((spy) => spy.mock.calls);
}

function forgetLogCalls() {
  consoleSpies.forEach((spy) => spy.mockClear());
}

function expectOneJsonLogLine(): string {
  const calls = logCalls();
  expect(calls).toHaveLength(1);
  expect(calls[0]).toHaveLength(1);
  const text = String(calls[0][0]);
  expect(text).not.toContain("\n");
  expect(JSON.parse(text)).toEqual(expect.any(Object));
  return text;
}

// 3 mugs at 1999 and 2 aprons at 500.
const twoLines = () => orderBody([line(1, 3), line(2, 2)], 6997);

test("answers a new order with 201 and a random UUID as its ID", async () => {
  expect(await post(twoLines())).toEqual({
    status: 201,
    body: { orderId: expect.stringMatching(UUID_V4) },
  });
});

test("stores a created order as confirmed, under its key", async () => {
  const request = twoLines();

  const orderId = await placeOrder(request);

  expect(await storedOrders()).toEqual([
    {
      id: orderId,
      idempotencyKey: request.idempotencyKey,
      status: "confirmed",
      createdAt: expect.any(Date),
    },
  ]);
});

test("stores each line with the product's name and unit price", async () => {
  const orderId = await placeOrder(twoLines());

  expect(await storedItems()).toEqual([
    {
      orderId,
      productId: 1,
      productName: "Mug",
      unitPrice: 1999,
      quantity: 3,
    },
    {
      orderId,
      productId: 2,
      productName: "Apron",
      unitPrice: 500,
      quantity: 2,
    },
  ]);
});

test("lowers the stock of each ordered product by its quantity and no other", async () => {
  await placeOrder(twoLines());

  expect(await stock()).toEqual({ 1: 7, 2: 8, 3: 10 });
});

test("an order can take exactly the remaining stock", async () => {
  await setProduct(1, { stock: 3 });

  await placeOrder(orderBody([line(1, 3)], 5997));

  expect(await stock()).toMatchObject({ 1: 0 });
});

test.each<[string, object]>([
  [
    "a unit price on a line",
    { lines: [{ productId: 1, quantity: 1, unitPrice: 1 }] },
  ],
  ["a name on a line", { lines: [{ productId: 1, quantity: 1, name: "Cup" }] }],
  ["a total of its own", { total: 1 }],
])(
  "rejects a request that carries %s and creates nothing",
  async (_, extra) => {
    const response = await post({
      ...orderBody([line(1, 1)], 1999),
      ...extra,
    });

    expect(response).toEqual({
      status: 400,
      body: { error: "invalid_request" },
    });
    await expectNothingOrdered();
    expect(await stock()).toMatchObject({ 1: 10 });
  },
);

test("answers a request of the wrong shape with 400 invalid_request", async () => {
  const response = await post(orderBody([line(1, 11)], 21989));

  expect(response).toEqual({
    status: 400,
    body: { error: "invalid_request" },
  });
  await expectNothingOrdered();
  expect(await stock()).toMatchObject({ 1: 10 });
});

test.each(["", "not json", '{"lines":'])(
  "answers a body that is not JSON with 400 invalid_request: %j",
  async (text) => {
    expect(await postText(text)).toEqual({
      status: 400,
      body: { error: "invalid_request" },
    });
    await expectNothingOrdered();
  },
);

test.each([
  ["too low", 6996],
  ["too high", 6998],
])(
  "rejects a total that is %s with the current total and stores nothing",
  async (_, expectedTotal) => {
    const response = await post({ ...twoLines(), expectedTotal });

    expect(response).toEqual({
      status: 409,
      body: { error: "price_changed", total: 6997 },
    });
    await expectNothingOrdered();
    expect(await stock()).toEqual({ 1: 10, 2: 10, 3: 10 });
  },
);

test("after a price change, the old total is rejected and the new one orders at the new price with the same key", async () => {
  const seen = orderBody([line(1, 2)], 3998);
  await setProduct(1, { price: 2099 });

  expect(await post(seen)).toEqual({
    status: 409,
    body: { error: "price_changed", total: 4198 },
  });
  await expectNothingOrdered();

  const orderId = await placeOrder({ ...seen, expectedTotal: 4198 });
  expect(await storedItems()).toMatchObject([{ orderId, unitPrice: 2099 }]);
  expect(await stock()).toMatchObject({ 1: 8 });
});

test("lists every short or unknown line, and no line that is fine", async () => {
  await setProduct(1, { stock: 2 });
  await setProduct(2, { stock: 0 });

  const response = await post(
    orderBody([line(1, 3), line(3, 1), line(99, 1), line(2, 1)], 11047),
  );

  expect(sortItems(response)).toEqual({
    status: 409,
    body: {
      error: "items_unavailable",
      items: [
        { productId: 1, available: 2 },
        { productId: 2, available: 0 },
        { productId: 99, available: null },
      ],
    },
  });
});

test("a cart whose products have all gone is told which, not that it is invalid", async () => {
  const response = await post(orderBody([line(98, 1), line(99, 2)], 0));

  expect(sortItems(response)).toEqual({
    status: 409,
    body: {
      error: "items_unavailable",
      items: [
        { productId: 98, available: null },
        { productId: 99, available: null },
      ],
    },
  });
  await expectNothingOrdered();
});

test.each([
  ["short stock", 1, 0],
  ["an unknown product", 99, null],
])(
  "reports %s rather than a wrong total when both apply",
  async (_, productId, available) => {
    await setProduct(1, { stock: 0 });

    const response = await post(orderBody([line(productId, 1)], 12345));

    expect(response).toEqual({
      status: 409,
      body: {
        error: "items_unavailable",
        items: [{ productId, available }],
      },
    });
  },
);

test("an order rejected for one line leaves no order, items or stock change", async () => {
  await setProduct(2, { stock: 1 });

  const response = await post(
    orderBody([line(1, 2), line(2, 2), line(3, 1)], 9548),
  );

  expect(response).toEqual({
    status: 409,
    body: {
      error: "items_unavailable",
      items: [{ productId: 2, available: 1 }],
    },
  });
  await expectNothingOrdered();
  expect(await stock()).toEqual({ 1: 10, 2: 1, 3: 10 });
});

test("an unexpected failure answers 500 internal_error and leaves nothing behind", async () => {
  try {
    await refuseOrderItems();

    expect(await post(twoLines())).toEqual({
      status: 500,
      body: { error: "internal_error" },
    });
  } finally {
    await allowOrderItems();
  }

  await expectNothingOrdered();
  expect(await stock()).toEqual({ 1: 10, 2: 10, 3: 10 });
});

test("the same request can create the order after an unexpected failure", async () => {
  const request = twoLines();
  try {
    await refuseOrderItems();
    expect((await post(request)).status).toBe(500);
  } finally {
    await allowOrderItems();
  }

  await placeOrder(request);

  expect(await storedOrders()).toHaveLength(1);
  expect(await stock()).toEqual({ 1: 7, 2: 8, 3: 10 });
});

test(
  "50 simultaneous orders for a stock of 10 sell exactly 10",
  async () => {
    await setProduct(1, { stock: 10 });

    const responses = await Promise.all(
      Array.from({ length: 50 }, () => post(orderBody([line(1, 1)], 1999))),
    );

    expect(responses.filter((each) => each.status === 201)).toHaveLength(10);
    expect(responses.filter((each) => each.status !== 201)).toEqual(
      Array(40).fill({
        status: 409,
        body: {
          error: "items_unavailable",
          items: [{ productId: 1, available: 0 }],
        },
      }),
    );
    expect(await stock()).toMatchObject({ 1: 0 });
    expect(await storedOrders()).toHaveLength(10);
  },
  SLOW,
);

test(
  "simultaneous orders never oversell when the stock does not divide evenly",
  async () => {
    await setProduct(1, { stock: 10 });

    const responses = await Promise.all(
      Array.from({ length: 20 }, () => post(orderBody([line(1, 3)], 5997))),
    );

    expect(responses.filter((each) => each.status === 201)).toHaveLength(3);
    expect(responses.filter((each) => each.status !== 201)).toEqual(
      Array(17).fill({
        status: 409,
        body: {
          error: "items_unavailable",
          items: [{ productId: 1, available: 1 }],
        },
      }),
    );
    expect(await stock()).toMatchObject({ 1: 1 });
    expect(await storedOrders()).toHaveLength(3);
    expect(await storedItems()).toHaveLength(3);
  },
  SLOW,
);

test(
  "simultaneous orders for the same products in opposite line order all succeed",
  async () => {
    const ORDERS = 40;
    await replaceProducts(
      getDb(),
      [1, 2, 3, 4, 5].map((id) =>
        product(id, `Product ${id}`, { stock: ORDERS }),
      ),
    );
    const forward = [1, 2, 3, 4, 5].map((id) => line(id, 1));
    const backward = [...forward].reverse();

    const responses = await Promise.all(
      Array.from({ length: ORDERS }, (_, i) =>
        post(orderBody(i % 2 === 0 ? forward : backward, 2500)),
      ),
    );

    expect(responses.map((each) => each.status)).toEqual(
      Array(ORDERS).fill(201),
    );
    expect(await stock()).toEqual({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
    expect(await storedOrders()).toHaveLength(ORDERS);
  },
  SLOW,
);

test("a stored line keeps its name and price when the product changes", async () => {
  await placeOrder(orderBody([line(1, 1)], 1999));
  const placed = await storedItems();

  await setProduct(1, { name: "Cup", price: 2500 });

  expect(await storedItems()).toEqual(placed);
  expect(placed).toMatchObject([{ productName: "Mug", unitPrice: 1999 }]);
});

test("a stored line survives the deletion of its product", async () => {
  await placeOrder(orderBody([line(1, 1)], 1999));
  const placed = await storedItems();

  await getDb().delete(products).where(eq(products.id, 1));

  expect(await storedItems()).toEqual(placed);
  expect(placed).toMatchObject([{ productName: "Mug", unitPrice: 1999 }]);
});

// 23514 is Postgres check_violation: any other failure must not pass.
test.each(["pending", "cancelled", ""])(
  "the database rejects the order status %j",
  async (status) => {
    await placeOrder(orderBody([line(1, 1)], 1999));

    await expect(
      getDb().execute(sql`update orders set status = ${status}`),
    ).rejects.toMatchObject({ cause: { code: "23514" } });
  },
);

test("a created order writes exactly one JSON log line with its ID", async () => {
  const orderId = await placeOrder(twoLines());

  expect(expectOneJsonLogLine()).toContain(orderId);
});

test("an internal error writes exactly one JSON log line with its cause", async () => {
  try {
    await refuseOrderItems();
    forgetLogCalls();

    expect((await post(twoLines())).status).toBe(500);
  } finally {
    await allowOrderItems();
  }

  // The constraint that failed, as Postgres names it.
  expect(expectOneJsonLogLine()).toContain("order_items_refused");
});

test("a repeated request does not log the order again", async () => {
  const request = twoLines();
  const orderId = await placeOrder(request);
  forgetLogCalls();

  expect((await post(request)).status).toBe(200);

  expect(logCalls().flat().join(" ")).not.toContain(orderId);
});

test.each([
  ["items_unavailable", [line(99, 1)], 0],
  ["price_changed", [line(1, 1)], 1],
])(
  "an order rejected as %s logs no order ID",
  async (error, lines, expectedTotal) => {
    const request = orderBody(lines, expectedTotal);

    expect((await post(request)).body.error).toBe(error);

    const ids = logCalls().flat().join(" ").match(ANY_UUID) ?? [];
    expect(ids.filter((id) => id !== request.idempotencyKey)).toEqual([]);
  },
);

test.each<[string, (request: ReturnType<typeof orderBody>) => object]>([
  ["unchanged", (request) => request],
  [
    "with its lines in another order",
    (request) => ({ ...request, lines: [...request.lines].reverse() }),
  ],
  [
    "with another expected total",
    (request) => ({ ...request, expectedTotal: 1 }),
  ],
])(
  "a repeat %s returns the existing order and changes nothing",
  async (_, repeat) => {
    const request = twoLines();
    const orderId = await placeOrder(request);
    const before = await shopState();

    expect(await post(repeat(request))).toEqual({
      status: 200,
      body: { orderId },
    });
    expect(await shopState()).toEqual(before);
  },
);

test.each([
  ["a price changed", () => setProduct(1, { price: 2500 })],
  ["the stock ran out", () => setProduct(1, { stock: 0 })],
  [
    "a product was deleted",
    () => getDb().delete(products).where(eq(products.id, 1)),
  ],
])("a repeat returns the existing order even after %s", async (_, change) => {
  const request = twoLines();
  const orderId = await placeOrder(request);
  await change();
  const before = await shopState();

  expect(await post(request)).toEqual({ status: 200, body: { orderId } });
  expect(await shopState()).toEqual(before);
});

test.each([
  ["another quantity", [line(1, 4), line(2, 2)]],
  ["an extra line", [line(1, 3), line(2, 2), line(3, 1)]],
  ["a missing line", [line(1, 3)]],
  ["another product", [line(1, 3), line(3, 2)]],
])("rejects a used key with %s and changes nothing", async (_, lines) => {
  const request = twoLines();
  const orderId = await placeOrder(request);
  const before = await shopState();

  expect(await post({ ...request, lines })).toEqual({
    status: 409,
    body: { error: "key_already_used", orderId },
  });
  expect(await shopState()).toEqual(before);
});

test.each([
  ["short stock", () => setProduct(1, { stock: 1 })],
  ["a price change", () => setProduct(1, { price: 2500 })],
])("a used key with a different cart wins over %s", async (_, change) => {
  const request = twoLines();
  const orderId = await placeOrder(request);
  await change();

  expect(await post({ ...request, lines: [line(1, 4)] })).toEqual({
    status: 409,
    body: { error: "key_already_used", orderId },
  });
});

test("invalid input is reported before a used key", async () => {
  const request = twoLines();
  await placeOrder(request);

  expect(await post({ ...request, lines: [line(1, 11)] })).toEqual({
    status: 400,
    body: { error: "invalid_request" },
  });
});

// A race: one round can pass by luck.
test(
  "the same request twice at once for the last item creates one order, and both answers carry its ID",
  async () => {
    for (let round = 0; round < 50; round++) {
      await clearOrders();
      await setProduct(1, { stock: 1 });
      const request = orderBody([line(1, 1)], 1999);

      const responses = await Promise.all([post(request), post(request)]);

      const rows = await storedOrders();
      expect(rows).toHaveLength(1);
      const body = { orderId: rows[0].id };
      expect(responses.sort((a, b) => a.status - b.status)).toEqual([
        { status: 200, body },
        { status: 201, body },
      ]);
      expect(await stock()).toMatchObject({ 1: 0 });
    }
  },
  SLOW,
);

test(
  "a burst of requests with one key creates one order",
  async () => {
    await setProduct(1, { stock: 1 });
    const request = orderBody([line(1, 1)], 1999);

    const responses = await Promise.all(
      Array.from({ length: 20 }, () => post(request)),
    );

    const rows = await storedOrders();
    expect(rows).toHaveLength(1);
    const body = { orderId: rows[0].id };
    expect(responses.filter((each) => each.status === 201)).toEqual([
      { status: 201, body },
    ]);
    expect(responses.filter((each) => each.status !== 201)).toEqual(
      Array(19).fill({ status: 200, body }),
    );
    expect(await storedItems()).toHaveLength(1);
    expect(await stock()).toMatchObject({ 1: 0 });
  },
  SLOW,
);

test(
  "two different carts sent at once with one key create only one of them",
  async () => {
    for (let round = 0; round < 20; round++) {
      await clearOrders();
      await setProduct(1, { stock: 10 });
      await setProduct(2, { stock: 10 });
      const key = crypto.randomUUID();

      const [mugs, aprons] = await Promise.all([
        post(orderBody([line(1, 1)], 1999, key)),
        post(orderBody([line(2, 1)], 500, key)),
      ]);

      const rows = await storedOrders();
      expect(rows).toHaveLength(1);
      const orderId = rows[0].id;
      const mugsWon = mugs.status === 201;
      const [winner, loser] = mugsWon ? [mugs, aprons] : [aprons, mugs];
      expect(winner).toEqual({ status: 201, body: { orderId } });
      expect(loser).toEqual({
        status: 409,
        body: { error: "key_already_used", orderId },
      });
      expect(await storedItems()).toMatchObject([
        { productId: mugsWon ? 1 : 2 },
      ]);
      expect(await stock()).toMatchObject(
        mugsWon ? { 1: 9, 2: 10 } : { 1: 10, 2: 9 },
      );
    }
  },
  SLOW,
);

test("a key rejected for short stock works once the stock is back", async () => {
  await setProduct(1, { stock: 0 });
  const request = orderBody([line(1, 1)], 1999);
  expect((await post(request)).body.error).toBe("items_unavailable");

  await setProduct(1, { stock: 1 });

  const orderId = await placeOrder(request);
  expect(await storedOrders()).toMatchObject([
    { id: orderId, idempotencyKey: request.idempotencyKey },
  ]);
  expect(await stock()).toMatchObject({ 1: 0 });
});
