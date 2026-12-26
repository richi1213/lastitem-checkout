import {
  expect,
  test,
  type APIRequestContext,
  type Page,
  type Route,
} from "@playwright/test";
import { eq, sql } from "drizzle-orm";
import { Client } from "pg";
import { createDb } from "@/db/client";
import { orderItems, orders, products } from "@/db/schema";
import {
  addButton,
  button,
  cartItem,
  cartItems,
  cartLink,
  catalogLink,
  emptyText,
  expectCount,
  expectNoToast,
  installClock,
  pauseClock,
  holdPrices,
  KEY,
  lines,
  minus,
  plus,
  quantity,
  remove,
  seedCart,
  storedCart,
  storeText,
  summary,
  toast,
  UUID_V4,
} from "../support/cart-page";
import { reseedProducts } from "../support/reseed-products";
import {
  allowOrderItems,
  clearOrders,
  product,
  productItem,
  refuseOrderItems,
  replaceProducts,
} from "../support/shop";

// Not getDb(): here DATABASE_URL is the development database.
const connectionString = process.env.TEST_DATABASE_URL!;
let db: ReturnType<typeof createDb>;
// Holds the table lock of the loading state test.
let locker: Client | undefined;

const INVALID =
  "Something is wrong with this cart. Reload the page and try again.";
const USED = "You already placed an order from this cart";
const PRICES = "Prices have changed";
const FAILED = "We could not place your order. Try again.";
const UNCONFIRMED =
  "We could not confirm your order. Trying again will not create a second order.";
const ORDER_URL = /\/orders\/[0-9a-f-]{36}$/i;
const UNKNOWN_ID = "3d6f0a8e-2b1c-4d5e-9f70-1a2b3c4d5e6f";

test.beforeAll(() => {
  db = createDb(connectionString);
});

test.beforeEach(async () => {
  // An order left from an earlier run would answer the fixed key.
  await clearOrders(db);
  await replaceProducts(db, [
    product(1, "Mug", { price: 1999, stock: 15 }),
    product(2, "Teapot", { price: 4550 }),
    product(3, "Rug", { price: 125000, stock: 5 }),
  ]);
});

// In a hook, not in the tests, so it also runs after a timeout.
test.afterEach(async () => {
  await locker?.end();
  locker = undefined;
  await db.execute(sql`alter table if exists orders_hidden rename to orders`);
  await allowOrderItems(db);
});

test.afterAll(async () => {
  await reseedProducts(db);
  await db.$client.end();
});

// Next.js has an alert of its own, so pick ours by its text.
const message = (page: Page, text: string) =>
  page.getByRole("alert").filter({ hasText: text });

const placeButton = (page: Page) => button(page, "Place order");
const placingButton = (page: Page) => button(page, "Placing order…");

// The heading of a loaded order (CONF-5).
const orderHeading = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Order confirmed", exact: true });

// The heading while nothing is known about the order.
const unknownOrderHeading = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Order", exact: true });

const loadingOrder = (page: Page) =>
  page.getByRole("status", { name: "Loading order" });

// The lock makes the server's query wait until the commit.
async function lockOrders() {
  locker = new Client({ connectionString });
  await locker.connect();
  await locker.query("begin");
  await locker.query("lock table orders in access exclusive mode");
  const client = locker;
  return () => client.query("commit");
}

const orderLines = (page: Page) =>
  page
    .getByRole("list", { name: "Order items", exact: true })
    .getByRole("listitem");

const orderLine = (page: Page, name: string) =>
  orderLines(page).filter({
    has: page.getByRole("heading", { name, exact: true }),
  });

// A number on its own, not part of an amount.
const count = (value: number) =>
  new RegExp(`(?<![\\d.,₾])${value}(?!\\d|[.,]\\d)`);

const storedOrders = () => db.select().from(orders);

async function stock() {
  const rows = await db.select().from(products);
  return Object.fromEntries(rows.map((row) => [row.id, row.stock]));
}

const setProduct = (
  id: number,
  values: Partial<typeof products.$inferInsert>,
) => db.update(products).set(values).where(eq(products.id, id));

async function openCart(page: Page, ...pairs: [number, number][]) {
  await seedCart(page, ...pairs);
  await page.goto("/cart");
  await expect(cartItems(page)).toHaveCount(pairs.length);
}

// An order made without the cart page, by the real server.
async function createOrder(
  request: APIRequestContext,
  expectedTotal: number,
  pairs: [number, number][],
  idempotencyKey: string = crypto.randomUUID(),
): Promise<string> {
  const response = await request.post("/api/orders", {
    data: { idempotencyKey, expectedTotal, lines: lines(...pairs) },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).orderId;
}

// Keeps order requests waiting until release() is called.
async function holdOrders(
  page: Page,
  send: (route: Route) => Promise<unknown> = (route) => route.continue(),
) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  const held = { requests: 0, release };
  await page.route("**/api/orders", async (route) => {
    held.requests += 1;
    await released;
    await send(route).catch(() => {});
  });
  return held;
}

// The server handles the order, and the browser never hears of it.
async function loseResponse(route: Route) {
  await route.fetch();
  await route.abort();
}

// Every message of ours on screen. The Next.js alert is outside main.
const messages = (page: Page) => page.getByRole("main").getByRole("alert");

async function expectConfirmation(page: Page) {
  await expect(page).toHaveURL(ORDER_URL);
  await expect(orderHeading(page)).toBeVisible();
}

async function expectCartKept(page: Page, ...pairs: [number, number][]) {
  await expect(cartItems(page)).toHaveCount(pairs.length);
  expect(await storedCart(page)).toMatchObject({
    idempotencyKey: KEY,
    lines: lines(...pairs),
  });
}

test("an order placed from the catalog opens its confirmation, empties the cart and lowers the stock", async ({
  page,
}) => {
  await replaceProducts(db, [
    product(1, "Mug", { price: 1999, stock: 5 }),
    product(2, "Teapot", { price: 4550, stock: 6 }),
  ]);
  await page.goto("/");
  await addButton(page, "Mug").click();
  await addButton(page, "Teapot").click();
  await expectCount(page, 2);
  await cartLink(page).click();
  await plus(page, "Mug").click();
  await plus(page, "Mug").click();
  await expect(quantity(page, "Mug")).toHaveText("3");
  await expect(summary(page)).toContainText("₾105.47");

  await placeButton(page).click();

  await expectConfirmation(page);
  await expect(orderLines(page)).toHaveCount(2);
  await expect(orderLine(page, "Mug")).toContainText("₾19.99");
  await expect(orderLine(page, "Mug")).toContainText(count(3), {
    useInnerText: true,
  });
  await expect(orderLine(page, "Mug")).toContainText("₾59.97");
  await expect(orderLine(page, "Teapot")).toContainText("₾45.50");
  await expect(summary(page)).toContainText("₾105.47");
  await expectCount(page, 0);
  expect(await storedCart(page)).toEqual({
    idempotencyKey: null,
    orderUnconfirmed: false,
    lines: [],
  });
  const rows = await storedOrders();
  expect(rows).toHaveLength(1);
  expect(new URL(page.url()).pathname).toBe(`/orders/${rows[0].id}`);
  expect(await stock()).toEqual({ 1: 2, 2: 5 });

  await catalogLink(page).click();
  await expect(productItem(page, "Mug")).toContainText("Only 2 left");
  await expect(productItem(page, "Teapot")).toContainText("Only 5 left");
});

test("the cart after a successful order has a new key", async ({ page }) => {
  await page.goto("/");
  await addButton(page, "Mug").click();
  await expectCount(page, 1);
  const first = (await storedCart(page)).idempotencyKey;
  await cartLink(page).click();
  await placeButton(page).click();
  await expectConfirmation(page);

  await catalogLink(page).click();
  await addButton(page, "Teapot").click();
  await expectCount(page, 1);

  const second = (await storedCart(page)).idempotencyKey;
  expect(second).toMatch(UUID_V4);
  expect(second).not.toBe(first);
});

test("Place order is enabled when no line is flagged", async ({ page }) => {
  await openCart(page, [1, 2], [3, 5]);

  await expect(placeButton(page)).toBeEnabled();
});

test("Place order is disabled while a line is short of stock", async ({
  page,
}) => {
  await setProduct(1, { stock: 1 });
  await openCart(page, [1, 2], [2, 1]);

  await expect(cartItem(page, "Mug")).toContainText("Only 1 left");
  await expect(placeButton(page)).toBeDisabled();
});

test("Place order is disabled while a product no longer exists", async ({
  page,
}) => {
  await openCart(page, [1, 1], [99, 1]);

  await expect(cartItems(page).last()).toContainText("No longer available");
  await expect(placeButton(page)).toBeDisabled();
});

test("a cart with an unconfirmed attempt shows the connection lost message and keeps Place order enabled despite a flag", async ({
  page,
}) => {
  await setProduct(1, { stock: 0 });
  await storeText(
    page,
    JSON.stringify({
      idempotencyKey: KEY,
      orderUnconfirmed: true,
      lines: lines([1, 1]),
    }),
  );

  await page.goto("/cart");

  await expect(cartItem(page, "Mug")).toContainText("Out of stock");
  await expect(message(page, UNCONFIRMED)).toBeVisible();
  await expect(placeButton(page)).toBeEnabled();
});

test("while an order is sent the button reads Placing order… and the cart cannot be changed", async ({
  page,
}) => {
  await openCart(page, [1, 2], [2, 2]);
  const controls = ["Mug", "Teapot"].flatMap((name) => [
    plus(page, name),
    minus(page, name),
    remove(page, name),
  ]);
  for (const control of controls) await expect(control).toBeEnabled();
  const held = await holdOrders(page);

  await placeButton(page).click();

  await expect(placingButton(page)).toBeDisabled();
  await expect(cartItems(page)).toHaveCount(2);
  for (const control of controls) await expect(control).toBeDisabled();

  held.release();
  await expectConfirmation(page);
});

test("an attempt is stored as unconfirmed while it is being sent", async ({
  page,
}) => {
  await openCart(page, [1, 1]);
  const held = await holdOrders(page);

  await placeButton(page).click();

  await expect.poll(() => held.requests).toBe(1);
  expect(await storedCart(page)).toEqual({
    idempotencyKey: KEY,
    orderUnconfirmed: true,
    lines: lines([1, 1]),
  });

  held.release();
  await expectConfirmation(page);
});

test("a double click on Place order creates one order", async ({ page }) => {
  await openCart(page, [1, 1]);
  const held = await holdOrders(page);

  await placeButton(page).dblclick();
  await expect(placingButton(page)).toBeDisabled();
  held.release();

  await expectConfirmation(page);
  expect(held.requests).toBe(1);
  expect(await storedOrders()).toHaveLength(1);
});

test("the empty cart is never shown between Place order and the confirmation", async ({
  page,
}) => {
  // Runs after every change to the page, before the browser paints it. Kept in
  // sessionStorage, so it is not lost if the confirmation is a full page load.
  await page.addInitScript(() => {
    new MutationObserver(() => {
      // innerText leaves out pages that are hidden.
      if (document.body?.innerText.includes("Your cart is empty")) {
        sessionStorage.setItem("flashed", "yes");
      }
    }).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
  });
  await openCart(page, [1, 1]);
  await page.evaluate(() => sessionStorage.removeItem("flashed"));

  await placeButton(page).click();

  await expectConfirmation(page);
  await expectCount(page, 0);
  await expect(emptyText(page)).toHaveCount(0);
  expect(
    await page.evaluate(() => sessionStorage.getItem("flashed")),
  ).toBeNull();
});

test("a repeated order for the same cart opens the existing confirmation and empties the cart", async ({
  page,
  request,
}) => {
  const orderId = await createOrder(request, 1999, [[1, 1]], KEY);
  await openCart(page, [1, 1]);

  await placeButton(page).click();

  await expectConfirmation(page);
  expect(new URL(page.url()).pathname).toBe(`/orders/${orderId}`);
  await expectCount(page, 0);
  expect(await storedOrders()).toHaveLength(1);
});

test("a changed price shows the old and new total, keeps the cart, and the buyer can order again", async ({
  page,
}) => {
  await openCart(page, [1, 2]);
  await expect(summary(page)).toContainText("₾39.98");
  await setProduct(1, { price: 2500 });

  await placeButton(page).click();

  await expect(message(page, PRICES)).toContainText("₾39.98");
  await expect(message(page, PRICES)).toContainText("₾50.00");
  await expect(summary(page)).toContainText("₾50.00");
  await expectCartKept(page, [1, 2]);
  expect(await storedOrders()).toEqual([]);

  await placeButton(page).click();

  await expectConfirmation(page);
  await expect(summary(page)).toContainText("₾50.00");
  expect(await storedOrders()).toMatchObject([{ idempotencyKey: KEY }]);
});

test("after a 409 of any kind the cart reloads prices without a page reload, and says they changed", async ({
  page,
  request,
}) => {
  await createOrder(request, 4550, [[2, 1]], KEY);
  await openCart(page, [1, 1]);
  await expect(summary(page)).toContainText("₾19.99");
  await setProduct(1, { price: 2500 });
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));

  await placeButton(page).click();

  await expect(cartItem(page, "Mug")).toContainText("₾25.00");
  await expect(message(page, USED)).toBeVisible();
  await expect(message(page, PRICES)).toContainText("₾19.99");
  await expect(message(page, PRICES)).toContainText("₾25.00");
  expect(await page.evaluate(() => "sameDocument" in window)).toBe(true);
});

test("short stock and a deleted product are all flagged, and the cart and key are kept", async ({
  page,
}) => {
  await openCart(page, [1, 3], [2, 2], [3, 1]);
  await setProduct(1, { stock: 1 });
  await db.delete(products).where(eq(products.id, 2));

  await placeButton(page).click();

  await expect(cartItem(page, "Mug")).toContainText("Only 1 left");
  await expect(
    cartItems(page).filter({ hasText: "No longer available" }),
  ).toHaveCount(1);
  await expect(cartItem(page, "Rug")).not.toContainText(
    /Only \d+ left|Out of stock/,
  );
  await expect(placeButton(page)).toBeDisabled();
  await expectCartKept(page, [1, 3], [2, 2], [3, 1]);
  expect(await storedOrders()).toEqual([]);
});

test("a rejection for short stock also says prices changed when the total did", async ({
  page,
}) => {
  await openCart(page, [1, 2], [2, 1]);
  await expect(summary(page)).toContainText("₾85.48");
  await setProduct(1, { stock: 1 });
  await setProduct(2, { price: 5000 });

  await placeButton(page).click();

  await expect(cartItem(page, "Mug")).toContainText("Only 1 left");
  await expect(message(page, PRICES)).toContainText("₾85.48");
  await expect(message(page, PRICES)).toContainText("₾89.98");
});

test("a deleted product changes the total, so the price message is shown", async ({
  page,
}) => {
  await openCart(page, [1, 1], [2, 1]);
  await expect(summary(page)).toContainText("₾65.49");
  await db.delete(products).where(eq(products.id, 2));

  await placeButton(page).click();

  await expect(message(page, PRICES)).toContainText("₾65.49");
  await expect(message(page, PRICES)).toContainText("₾19.99");
});

test("a rejection that leaves the total unchanged shows no price message", async ({
  page,
}) => {
  await openCart(page, [1, 2]);
  await setProduct(1, { stock: 1 });

  await placeButton(page).click();

  await expect(cartItem(page, "Mug")).toContainText("Only 1 left");
  await expect(message(page, PRICES)).toHaveCount(0);
});

test("an answered rejection confirms the attempt, and its message is gone after a reload", async ({
  page,
}) => {
  await openCart(page, [1, 1]);
  await setProduct(1, { price: 2500 });
  await placeButton(page).click();
  await expect(message(page, PRICES)).toBeVisible();

  await expect
    .poll(() => storedCart(page))
    .toMatchObject({ orderUnconfirmed: false });
  await page.reload();

  await expect(cartItem(page, "Mug")).toContainText("₾25.00");
  await expect(message(page, PRICES)).toHaveCount(0);
  await expect(message(page, UNCONFIRMED)).toHaveCount(0);
});

test("a used key links to its order, keeps the cart, and pressing again orders it", async ({
  page,
  request,
}) => {
  const first = await createOrder(request, 4550, [[2, 1]], KEY);
  await openCart(page, [1, 1]);

  await placeButton(page).click();

  await expect(message(page, USED)).toBeVisible();
  await expect(
    message(page, USED).getByRole("link", {
      name: "View that order",
      exact: true,
    }),
  ).toHaveAttribute("href", `/orders/${first}`);
  await expect(cartItem(page, "Mug")).toBeVisible();
  const cart = await storedCart(page);
  expect(cart).toEqual({
    idempotencyKey: expect.stringMatching(UUID_V4),
    orderUnconfirmed: false,
    lines: lines([1, 1]),
  });
  expect(cart.idempotencyKey).not.toBe(KEY);

  await placeButton(page).click();

  await expectConfirmation(page);
  expect(new URL(page.url()).pathname).not.toBe(`/orders/${first}`);
  await expect(orderLine(page, "Mug")).toBeVisible();
  expect(await storedOrders()).toHaveLength(2);
});

test("an unexpected failure says the order could not be placed, keeps the cart, and trying again works", async ({
  page,
}) => {
  await openCart(page, [1, 2]);
  await refuseOrderItems(db);

  await placeButton(page).click();

  await expect(message(page, FAILED)).toBeVisible();
  await expectCartKept(page, [1, 2]);
  expect(await storedOrders()).toEqual([]);

  await allowOrderItems(db);
  await placeButton(page).click();

  await expectConfirmation(page);
  expect(await storedOrders()).toMatchObject([{ idempotencyKey: KEY }]);
});

test("after an internal_error the attempt is still unconfirmed when the cart is reopened", async ({
  page,
}) => {
  await openCart(page, [1, 1]);
  await refuseOrderItems(db);
  await placeButton(page).click();
  await expect(message(page, FAILED)).toBeVisible();
  expect(await storedCart(page)).toMatchObject({ orderUnconfirmed: true });

  await page.reload();

  await expect(cartItem(page, "Mug")).toBeVisible();
  await expect(message(page, UNCONFIRMED)).toBeVisible();
});

test("an invalid_request says something is wrong with the cart and keeps it", async ({
  page,
}) => {
  await openCart(page, [1, 2]);
  // The cart never sends invalid input, so add a field the server rejects.
  await page.route("**/api/orders", (route) =>
    route.continue({
      postData: JSON.stringify({
        ...route.request().postDataJSON(),
        unknownField: true,
      }),
    }),
  );

  await placeButton(page).click();

  await expect(message(page, INVALID)).toBeVisible();
  await expectCartKept(page, [1, 2]);
  expect(await storedCart(page)).toMatchObject({ orderUnconfirmed: false });
  expect(await storedOrders()).toEqual([]);
});

test("after a lost response for the last item, a reload still leads to the one order", async ({
  page,
}) => {
  await setProduct(1, { stock: 1 });
  await openCart(page, [1, 1]);
  await page.route("**/api/orders", loseResponse);
  await placeButton(page).click();
  await expect(message(page, UNCONFIRMED)).toBeVisible();
  const rows = await storedOrders();
  expect(rows).toHaveLength(1);
  await page.unroute("**/api/orders");

  await page.reload();

  await expect(cartItem(page, "Mug")).toContainText("Out of stock");
  await expect(message(page, UNCONFIRMED)).toBeVisible();
  await expect(placeButton(page)).toBeEnabled();

  await placeButton(page).click();

  await expectConfirmation(page);
  expect(new URL(page.url()).pathname).toBe(`/orders/${rows[0].id}`);
  await expectCount(page, 0);
  expect(await storedOrders()).toHaveLength(1);
  expect(await db.select().from(orderItems)).toHaveLength(1);
  expect(await stock()).toMatchObject({ 1: 0 });
});

test("a lost request shows the connection lost message at once, keeps the cart, and trying again works", async ({
  page,
}) => {
  await openCart(page, [1, 2]);
  await page.route("**/api/orders", (route) => route.abort());

  await placeButton(page).click();

  await expect(message(page, UNCONFIRMED)).toBeVisible();
  await expectCartKept(page, [1, 2]);
  expect(await storedCart(page)).toMatchObject({ orderUnconfirmed: true });
  expect(await storedOrders()).toEqual([]);

  await page.unroute("**/api/orders");
  await placeButton(page).click();

  await expectConfirmation(page);
  expect(await storedOrders()).toMatchObject([{ idempotencyKey: KEY }]);
});

test("a product added while an order is sent stays in the cart, under a new key", async ({
  page,
}) => {
  await openCart(page, [1, 1]);
  const held = await holdOrders(page);
  await placeButton(page).click();
  await catalogLink(page).click();
  await addButton(page, "Teapot").click();
  await expectCount(page, 2);

  held.release();

  await expectConfirmation(page);
  await expect(orderLines(page)).toHaveCount(1);
  await expect(orderLine(page, "Mug")).toBeVisible();
  await expectCount(page, 1);
  const cart = await storedCart(page);
  expect(cart).toEqual({
    idempotencyKey: expect.stringMatching(UUID_V4),
    orderUnconfirmed: false,
    lines: lines([2, 1]),
  });
  expect(cart.idempotencyKey).not.toBe(KEY);
});

test("a rejection says so when a product was added while the order was sent", async ({
  page,
}) => {
  await openCart(page, [1, 1]);
  await setProduct(1, { price: 2500 });
  const held = await holdOrders(page);
  await placeButton(page).click();
  await catalogLink(page).click();
  await addButton(page, "Teapot").click();
  await expectCount(page, 2);
  await cartLink(page).click();
  await expect(placingButton(page)).toBeVisible();

  held.release();

  await expect(cartItems(page)).toHaveCount(2);
  await expect(placeButton(page)).toBeEnabled();
  await expect(message(page, FAILED)).toBeVisible();
});

test("a rejection says so when a product was added after it arrived, before the cart was seen again", async ({
  page,
}) => {
  await openCart(page, [1, 1]);
  await setProduct(1, { price: 2500 });
  const held = await holdOrders(page);
  await placeButton(page).click();
  // Sent, so the attempt is stored as unconfirmed by now.
  await expect.poll(() => held.requests).toBe(1);
  await catalogLink(page).click();
  await expect(productItem(page, "Mug")).toBeVisible();

  held.release();
  // The answer was handled while the cart page was hidden.
  await expect
    .poll(() => storedCart(page))
    .toMatchObject({ orderUnconfirmed: false });
  await addButton(page, "Teapot").click();
  await expectCount(page, 2);
  await cartLink(page).click();

  await expect(cartItems(page)).toHaveCount(2);
  await expect(placeButton(page)).toBeEnabled();
  await expect(message(page, FAILED)).toBeVisible();
});

test("a changed price is shown in both of two tabs that order the same cart", async ({
  page,
  context,
}) => {
  await openCart(page, [1, 1]);
  const other = await context.newPage();
  await other.goto("/cart");
  await expect(summary(other)).toContainText("₾19.99");
  await setProduct(1, { price: 2500 });
  const held = await holdOrders(page);
  const otherHeld = await holdOrders(other);
  await placeButton(page).click();
  await expect(message(other, UNCONFIRMED)).toBeVisible();
  await placeButton(other).click();
  await expect(placingButton(other)).toBeVisible();

  held.release();
  await expect(message(page, PRICES)).toContainText("₾25.00");
  otherHeld.release();

  await expect(message(other, PRICES)).toContainText("₾19.99");
  await expect(message(other, PRICES)).toContainText("₾25.00");
});

test("a lost response stays unconfirmed after another tab's rejection", async ({
  page,
  context,
}) => {
  await setProduct(1, { stock: 1 });
  await openCart(page, [1, 1]);
  await setProduct(1, { price: 2500 });
  // Opened later, so only this tab knows the current price.
  const other = await context.newPage();
  await other.goto("/cart");
  await expect(summary(other)).toContainText("₾25.00");
  const held = await holdOrders(page);
  const otherHeld = await holdOrders(other, loseResponse);
  await placeButton(page).click();
  await expect(message(other, UNCONFIRMED)).toBeVisible();
  await placeButton(other).click();
  await expect(placingButton(other)).toBeVisible();

  held.release();
  await expect
    .poll(() => storedCart(page))
    .toMatchObject({ orderUnconfirmed: false });
  otherHeld.release();

  await expect(message(other, UNCONFIRMED)).toBeVisible();
  expect(await storedOrders()).toHaveLength(1);
  await other.reload();
  await expect(cartItem(other, "Mug")).toContainText("Out of stock");
  await expect(placeButton(other)).toBeEnabled();
});

test("the link to an earlier order stays while its cart is changed, and goes with a new cart", async ({
  page,
  context,
  request,
}) => {
  await createOrder(request, 4550, [[2, 1]], KEY);
  await openCart(page, [1, 1]);
  await placeButton(page).click();
  await expect(message(page, USED)).toBeVisible();

  await plus(page, "Mug").click();
  await expect(quantity(page, "Mug")).toHaveText("2");
  await expect(message(page, USED)).toBeVisible();

  const other = await context.newPage();
  await other.goto("/cart");
  await placeButton(other).click();
  await expectConfirmation(other);
  await catalogLink(other).click();
  await addButton(other, "Teapot").click();

  await expect(cartItem(page, "Teapot")).toBeVisible();
  await expect(messages(page)).toHaveCount(0);
});

test("lowering a short line after a rejection brings up no message", async ({
  page,
}) => {
  await openCart(page, [1, 2]);
  await setProduct(1, { stock: 1 });
  await placeButton(page).click();
  await expect(cartItem(page, "Mug")).toContainText("Only 1 left");

  await minus(page, "Mug").click();

  await expect(placeButton(page)).toBeEnabled();
  await expect(messages(page)).toHaveCount(0);
});

test("a message is gone when the cart is left and reopened", async ({
  page,
  request,
}) => {
  await createOrder(request, 4550, [[2, 1]], KEY);
  await openCart(page, [1, 1]);
  await placeButton(page).click();
  await expect(message(page, USED)).toBeVisible();

  await catalogLink(page).click();
  await expect(productItem(page, "Mug")).toBeVisible();
  await cartLink(page).click();

  await expect(placeButton(page)).toBeEnabled();
  await expect(messages(page)).toHaveCount(0);
});

test("after a 409 the cart stays locked, without a message, until prices are reloaded", async ({
  page,
}) => {
  await openCart(page, [1, 1]);
  await setProduct(1, { price: 2500 });
  const held = await holdPrices(page);

  await placeButton(page).click();

  await expect.poll(() => held.requests).toBe(1);
  await expect(placingButton(page)).toBeDisabled();
  await expect(plus(page, "Mug")).toBeDisabled();
  await expect(messages(page)).toHaveCount(0);

  held.release();
  await expect(message(page, PRICES)).toContainText("₾25.00");
  await expect(placeButton(page)).toBeEnabled();
});

test("when prices cannot be reloaded after a 409, the cart shows the error, and Retry shows the changed total", async ({
  page,
}) => {
  await openCart(page, [1, 1]);
  await setProduct(1, { price: 2500 });
  await page.route("**/api/products*", (route) => route.abort());

  await placeButton(page).click();

  await expect(message(page, "We could not load the prices.")).toBeVisible();
  await expect(placeButton(page)).toHaveCount(0);

  await page.unroute("**/api/products*");
  await button(page, "Retry").click();

  await expect(message(page, PRICES)).toContainText("₾19.99");
  await expect(message(page, PRICES)).toContainText("₾25.00");
});

test("there is no Place order button when prices cannot be loaded", async ({
  page,
}) => {
  await seedCart(page, [1, 1]);
  await page.route("**/api/products*", (route) => route.abort());

  await page.goto("/cart");

  await expect(message(page, "We could not load the prices.")).toBeVisible();
  await expect(placeButton(page)).toHaveCount(0);
});

const mugsAndTeapot = (request: APIRequestContext) =>
  createOrder(request, 10547, [
    [1, 3],
    [2, 1],
  ]);

const orderTime = (page: Page) =>
  page.locator("time").filter({ visible: true });

test("the confirmation shows the order ID, status, lines and total", async ({
  page,
  request,
}) => {
  const id = await mugsAndTeapot(request);

  await page.goto(`/orders/${id}`);

  await expect(orderHeading(page)).toBeVisible();
  const main = page.getByRole("main");
  await expect(main).toContainText(id);
  await expect(main).toContainText(/confirmed/i);
  await expect(orderLines(page)).toHaveCount(2);
  await expect(orderLine(page, "Mug")).toContainText("₾19.99");
  await expect(orderLine(page, "Mug")).toContainText(count(3), {
    useInnerText: true,
  });
  await expect(orderLine(page, "Mug")).toContainText("₾59.97");
  await expect(orderLine(page, "Teapot")).toContainText("₾45.50");
  await expect(orderLine(page, "Teapot")).toContainText(count(1), {
    useInnerText: true,
  });
  await expect(summary(page)).toContainText("Total");
  await expect(summary(page)).toContainText("₾105.47");
});

test.describe("for a visitor in another time zone", () => {
  test.use({ timezoneId: "America/New_York" });

  test("the confirmation shows the time in Tbilisi, labelled as Tbilisi time", async ({
    page,
    request,
  }) => {
    const id = await mugsAndTeapot(request);
    await db
      .update(orders)
      .set({ createdAt: new Date("2026-01-01T21:30:00Z") })
      .where(eq(orders.id, id));

    await page.goto(`/orders/${id}`);

    await expect(orderTime(page)).toContainText("01:30");
    await expect(orderTime(page)).toContainText(/\b0?2\b/);
    await expect(orderTime(page)).toContainText("January");
    await expect(orderTime(page)).toContainText("2026");
    await expect(page.getByRole("main")).toContainText("Tbilisi time");
  });
});

test("later product changes do not alter the confirmation", async ({
  page,
  request,
}) => {
  const id = await mugsAndTeapot(request);
  await setProduct(1, { name: "Cup", price: 2500 });
  await db.delete(products).where(eq(products.id, 2));

  await page.goto(`/orders/${id}`);

  await expect(orderLine(page, "Mug")).toContainText("₾19.99");
  await expect(orderLine(page, "Teapot")).toContainText("₾45.50");
  await expect(summary(page)).toContainText("₾105.47");
});

test("anyone with the link can open the confirmation", async ({
  browser,
  baseURL,
  request,
}) => {
  const id = await mugsAndTeapot(request);
  const visitor = await browser.newContext({ baseURL });
  const page = await visitor.newPage();

  await page.goto(`/orders/${id}`);

  await expect(orderHeading(page)).toBeVisible();
  await expect(page.getByRole("main")).toContainText(id);
  await visitor.close();
});

test("search engines are told not to index an order page", async ({
  page,
  request,
}) => {
  const id = await mugsAndTeapot(request);

  await page.goto(`/orders/${id}`);
  // The not-found page is not indexed either, so wait for the order itself.
  await expect(orderHeading(page)).toBeVisible();

  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute(
    "content",
    /noindex/,
  );
});

for (const [kind, id] of [
  ["an unknown", UNKNOWN_ID],
  ["a malformed", "not-a-uuid"],
]) {
  test(`${kind} order ID shows the not-found page with a catalog link`, async ({
    page,
  }) => {
    await page.goto(`/orders/${id}`);

    await expect(
      page.getByRole("heading", { level: 1, name: "Page not found" }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("main")
        .getByRole("link", { name: "Browse the catalog", exact: true }),
    ).toHaveAttribute("href", "/");
  });
}

test("a placeholder order is shown while the order loads", async ({
  page,
  request,
}) => {
  const id = await mugsAndTeapot(request);
  const unlock = await lockOrders();

  // The page is streamed and cannot finish loading while the table is locked.
  await page.goto(`/orders/${id}`, { waitUntil: "commit" });

  await expect(loadingOrder(page)).toBeVisible();
  await expect(orderLines(page)).toHaveCount(0);

  await unlock();

  await expect(orderLines(page)).toHaveCount(2);
  await expect(loadingOrder(page)).toBeHidden();
});

test("the heading is Order while the order loads, and Order confirmed once loaded", async ({
  page,
  request,
}) => {
  const id = await mugsAndTeapot(request);
  const unlock = await lockOrders();

  await page.goto(`/orders/${id}`, { waitUntil: "commit" });

  await expect(loadingOrder(page)).toBeVisible();
  await expect(unknownOrderHeading(page)).toBeVisible();
  await expect(orderHeading(page)).toHaveCount(0);

  await unlock();

  await expect(orderHeading(page)).toBeVisible();
  await expect(unknownOrderHeading(page)).toHaveCount(0);
});

test("an unknown order never shows Order confirmed", async ({ page }) => {
  // Records the heading however briefly it is in the page, hidden or not.
  await page.addInitScript(() => {
    const seen = window as Window & { confirmed?: boolean };
    seen.confirmed = false;
    new MutationObserver(() => {
      for (const heading of document.querySelectorAll("h1")) {
        if (heading.textContent === "Order confirmed") seen.confirmed = true;
      }
    }).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
  const unlock = await lockOrders();

  await page.goto(`/orders/${UNKNOWN_ID}`, { waitUntil: "commit" });

  await expect(loadingOrder(page)).toBeVisible();
  await expect(unknownOrderHeading(page)).toBeVisible();
  await expect(orderHeading(page)).toHaveCount(0);

  await unlock();

  await expect(
    page.getByRole("heading", { level: 1, name: "Page not found" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => (window as Window & { confirmed?: boolean }).confirmed,
    ),
  ).toBe(false);
});

test("a catalog link follows the total of a loaded order", async ({
  page,
  request,
}) => {
  const id = await mugsAndTeapot(request);

  await page.goto(`/orders/${id}`);

  const link = page.getByRole("main").getByRole("link");
  await expect(link).toHaveAttribute("href", "/");
  const total = await summary(page)
    .getByText("Total", { exact: true })
    .boundingBox();
  const below = await link.boundingBox();
  expect(below!.y).toBeGreaterThanOrEqual(total!.y + total!.height);
});

test("the order tab is titled Order | lastitem-checkout", async ({
  page,
  request,
}) => {
  const id = await mugsAndTeapot(request);

  await page.goto(`/orders/${id}`);

  await expect(page).toHaveTitle("Order | lastitem-checkout");
});

test("a placed order shows no toast", async ({ page }) => {
  await openCart(page, [1, 1]);

  await placeButton(page).click();

  await expectConfirmation(page);
  await expectNoToast(page);
});

test("a failed order shows no toast", async ({ page }) => {
  await openCart(page, [1, 1]);
  await setProduct(1, { price: 2500 });

  await placeButton(page).click();

  await expect(message(page, PRICES)).toBeVisible();
  await expectNoToast(page);
});

test.describe("with a toast over Place order on a phone-sized screen", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  type Box = { x: number; y: number; width: number; height: number };

  const inside = (box: Box, { x, y }: { x: number; y: number }) =>
    x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height;

  // Leaves the clock paused, so the toast cannot expire by itself.
  async function coverPlaceOrder(page: Page) {
    await installClock(page);
    await openCart(page, [1, 1], [2, 1], [3, 1]);
    await pauseClock(page);
    await remove(page, "Rug").click();
    await expect(toast(page)).toHaveText("Rug removed from cart");
    const text = toast(page).locator("p");
    // It slides in, so wait until it has stopped moving.
    await text.evaluate((element) =>
      Promise.all(element.getAnimations().map((each) => each.finished)),
    );
    // The toast is 20 px from the bottom: end the screen 20 px below the button.
    const before = (await placeButton(page).boundingBox())!;
    await page.setViewportSize({
      width: 375,
      height: Math.ceil(before.y + before.height) + 20,
    });
    return {
      toastBox: (await text.boundingBox())!,
      buttonBox: (await placeButton(page).boundingBox())!,
    };
  }

  test("a tap on the toast closes it and places no order", async ({ page }) => {
    let requests = 0;
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/api/orders") requests += 1;
    });
    const { toastBox, buttonBox } = await coverPlaceOrder(page);
    const point = {
      x: toastBox.x + toastBox.width / 2,
      y: toastBox.y + toastBox.height / 2,
    };
    expect(inside(toastBox, point)).toBe(true);
    expect(inside(buttonBox, point)).toBe(true);

    await page.mouse.click(point.x, point.y);

    await expect(toast(page)).toHaveText("");
    await expect(page).toHaveURL(/\/cart$/);
    expect(requests).toBe(0);
    expect(await storedOrders()).toEqual([]);

    // With the toast gone, the same point is Place order.
    await page.clock.resume();
    await page.mouse.click(point.x, point.y);

    await expectConfirmation(page);
    expect(requests).toBe(1);
    expect(await storedOrders()).toHaveLength(1);
  });

  test("a click beside the toast reaches what is under it", async ({
    page,
  }) => {
    const { toastBox, buttonBox } = await coverPlaceOrder(page);
    // Between the left edges of the button and of the toast.
    const point = {
      x: (buttonBox.x + toastBox.x) / 2,
      y: toastBox.y + toastBox.height / 2,
    };
    expect(inside(toastBox, point)).toBe(false);
    expect(inside(buttonBox, point)).toBe(true);
    await expect(toast(page)).toHaveText("Rug removed from cart");

    await page.clock.resume();
    await page.mouse.click(point.x, point.y);

    await expectConfirmation(page);
  });
});

test("a failed load of an order shows a message, and Retry loads it", async ({
  page,
  request,
}) => {
  const id = await mugsAndTeapot(request);
  const loadError = message(page, "We could not load the order.");
  await db.execute(sql`alter table orders rename to orders_hidden`);

  await page.goto(`/orders/${id}`);

  await expect(loadError).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Page not found" }),
  ).toHaveCount(0);

  await db.execute(sql`alter table orders_hidden rename to orders`);
  await button(page, "Retry").click();

  await expect(orderLines(page)).toHaveCount(2);
  await expect(loadError).toBeHidden();
});

test("the heading is Order when loading fails, and Order confirmed after Retry", async ({
  page,
  request,
}) => {
  const id = await mugsAndTeapot(request);
  await db.execute(sql`alter table orders rename to orders_hidden`);

  await page.goto(`/orders/${id}`);

  await expect(message(page, "We could not load the order.")).toBeVisible();
  await expect(unknownOrderHeading(page)).toBeVisible();
  await expect(orderHeading(page)).toHaveCount(0);

  await db.execute(sql`alter table orders_hidden rename to orders`);
  await button(page, "Retry").click();

  await expect(orderHeading(page)).toBeVisible();
  await expect(unknownOrderHeading(page)).toHaveCount(0);
});
