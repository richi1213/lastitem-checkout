import { expect, test, type Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import { createDb } from "@/db/client";
import { products } from "@/db/schema";
import {
  addButton,
  button,
  cartItem,
  cartItems,
  cartLink,
  cartList,
  cartText,
  catalogLink,
  emptyText,
  expectCount,
  expectNoToast,
  installClock,
  pauseClock,
  holdPrices,
  header,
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
  toastTextBox,
  UUID_V4,
} from "../support/cart-page";
import { reseedProducts } from "../support/reseed-products";
import {
  product,
  productItem,
  productItems,
  replaceProducts,
} from "../support/shop";

// Not getDb(): here DATABASE_URL is the development database.
const connectionString = process.env.TEST_DATABASE_URL!;
let db: ReturnType<typeof createDb>;

test.beforeAll(() => {
  db = createDb(connectionString);
});

test.beforeEach(async () => {
  await replaceProducts(db, [
    product(1, "Mug", { price: 1999, stock: 15 }),
    product(2, "Teapot", { price: 4550 }),
    product(3, "Rug", { price: 125000, stock: 5 }),
  ]);
});

test.afterAll(async () => {
  await reseedProducts(db);
  await db.$client.end();
});

const loadingCart = (page: Page) =>
  page.getByRole("status", { name: "Loading cart" });

// Next.js has an alert of its own, so pick ours by its text.
const loadError = (page: Page) =>
  page.getByRole("alert").filter({ hasText: "We could not load the prices." });

test("the header counts all units, on every screen", async ({ page }) => {
  await seedCart(page, [1, 2], [2, 3]);

  await page.goto("/");
  await expectCount(page, 5);

  await page.goto("/cart");
  await expectCount(page, 5);
});

test("the header shows Cart 0 for an empty cart", async ({ page }) => {
  await page.goto("/");

  await expectCount(page, 0);
});

test("Add puts one unit in the cart", async ({ page }) => {
  await page.goto("/");

  await addButton(page, "Mug").click();
  await expectCount(page, 1);
  await addButton(page, "Mug").click();
  await expectCount(page, 2);

  await cartLink(page).click();
  await expect(cartItems(page)).toHaveCount(1);
  await expect(quantity(page, "Mug")).toHaveText("2");
});

test("Add is disabled until the cart is loaded", async ({ page }) => {
  // Without its script files the page never becomes interactive.
  await page.route("**/*.js", (route) => route.abort());

  await page.goto("/");

  await expect(addButton(page, "Mug")).toBeDisabled();
});

test("Add is disabled for a product that is out of stock", async ({ page }) => {
  await replaceProducts(db, [
    product(1, "Mug", { stock: 0 }),
    product(2, "Teapot"),
  ]);

  await page.goto("/");

  await expect(addButton(page, "Teapot")).toBeEnabled();
  await expect(addButton(page, "Mug")).toBeDisabled();
  await expect(productItem(page, "Mug")).toContainText("Out of stock");
  await expect(productItem(page, "Mug")).not.toContainText(
    /Only \d+ in stock|Maximum 10 per order/,
  );
});

test("Add is disabled with Only N in stock once the cart holds all of it", async ({
  page,
}) => {
  await replaceProducts(db, [
    product(1, "Mug", { stock: 2 }),
    product(2, "Teapot"),
  ]);
  await page.goto("/");

  await addButton(page, "Mug").click();
  await expectCount(page, 1);
  await expect(addButton(page, "Mug")).toBeEnabled();
  await expect(productItem(page, "Mug")).not.toContainText("in stock");

  await addButton(page, "Mug").click();
  await expect(addButton(page, "Mug")).toBeDisabled();
  await expect(productItem(page, "Mug")).toContainText("Only 2 in stock");
  await expect(addButton(page, "Teapot")).toBeEnabled();
});

test("Add is disabled with Maximum 10 per order at 10 units", async ({
  page,
}) => {
  await seedCart(page, [1, 9]);
  await page.goto("/");

  await addButton(page, "Mug").click();

  await expectCount(page, 10);
  await expect(addButton(page, "Mug")).toBeDisabled();
  await expect(productItem(page, "Mug")).toContainText("Maximum 10 per order");
});

test("Add shows the stock message when both limits apply", async ({ page }) => {
  await seedCart(page, [2, 10]);

  await page.goto("/");

  await expectCount(page, 10);
  await expect(addButton(page, "Teapot")).toBeDisabled();
  await expect(productItem(page, "Teapot")).toContainText("Only 10 in stock");
  await expect(productItem(page, "Teapot")).not.toContainText("Maximum");
});

test("N in cart at the Add button follows the cart", async ({ page }) => {
  await page.goto("/");
  const mug = productItem(page, "Mug");
  await expect(addButton(page, "Mug")).toBeEnabled();
  await expect(mug).not.toContainText("in cart");

  await addButton(page, "Mug").click();
  await expect(mug).toContainText("1 in cart");
  await addButton(page, "Mug").click();
  await expect(mug).toContainText("2 in cart");

  await cartLink(page).click();
  await plus(page, "Mug").click();
  await expect(quantity(page, "Mug")).toHaveText("3");
  await catalogLink(page).click();
  await expect(mug).toContainText("3 in cart");

  await cartLink(page).click();
  await remove(page, "Mug").click();
  await expect(emptyText(page)).toBeVisible();
  await catalogLink(page).click();
  await expect(mug).toBeVisible();
  await expect(mug).not.toContainText("in cart");
});

test("a product that is not in the cart shows no in cart text", async ({
  page,
}) => {
  await seedCart(page, [1, 2]);

  await page.goto("/");

  await expect(productItem(page, "Mug")).toContainText("2 in cart");
  await expect(productItem(page, "Teapot")).toBeVisible();
  await expect(productItem(page, "Teapot")).not.toContainText("in cart");
});

for (const [stock, units, reason] of [
  [2, 2, "Only 2 in stock"],
  [15, 10, "Maximum 10 per order"],
] as const) {
  test(`N in cart is shown together with ${reason}`, async ({ page }) => {
    await replaceProducts(db, [product(1, "Mug", { stock })]);
    await seedCart(page, [1, units]);

    await page.goto("/");

    await expect(productItem(page, "Mug")).toContainText(`${units} in cart`);
    await expect(productItem(page, "Mug")).toContainText(reason);
    await expect(addButton(page, "Mug")).toBeDisabled();
  });
}

test("the notification area is in the page and empty before any toast", async ({
  page,
}) => {
  await seedCart(page, [1, 1]);

  await page.goto("/");
  await expect(addButton(page, "Mug")).toBeEnabled();
  await expect(toast(page)).toHaveText("");

  await page.goto("/cart");
  await expect(cartItem(page, "Mug")).toBeVisible();
  await expect(toast(page)).toHaveText("");
});

test("Add shows a toast that names the added product", async ({ page }) => {
  await page.goto("/");

  await addButton(page, "Mug").click();

  await expect(toast(page)).toHaveText("Mug added to cart");
});

for (const [which, pairs] of [
  [
    "one of two lines",
    [
      [1, 2],
      [2, 1],
    ],
  ],
  ["the last line", [[1, 2]]],
] satisfies [string, [number, number][]][]) {
  test(`removing ${which} shows a toast that names the removed product`, async ({
    page,
  }) => {
    await seedCart(page, ...pairs);
    await page.goto("/cart");

    await remove(page, "Mug").click();

    await expect(toast(page)).toHaveText("Mug removed from cart");
  });
}

test("removing a product that no longer exists shows Product removed from cart", async ({
  page,
}) => {
  await seedCart(page, [1, 1], [99, 1]);
  await page.goto("/cart");

  await button(page, "Remove unavailable product").click();

  await expect(toast(page)).toHaveText("Product removed from cart");
});

// Writing to localStorage from the page itself fires no storage event in it, so
// the screen stays behind the stored cart, as if it had not heard of another tab.
const storeUnnoticed = (page: Page, text: string) =>
  page.evaluate((value) => localStorage.setItem("cart", value), text);

test("an Add that changes nothing shows no toast", async ({ page }) => {
  await page.goto("/");
  await expect(addButton(page, "Mug")).toBeEnabled();
  await storeUnnoticed(page, cartText([1, 10]));

  await addButton(page, "Mug").click();

  // The press has been handled once the screen has caught up.
  await expect(productItem(page, "Mug")).toContainText("Maximum 10 per order");
  await expectNoToast(page);
  expect(await storedCart(page)).toMatchObject({ lines: lines([1, 10]) });
});

test("a Remove that changes nothing shows no toast", async ({ page }) => {
  await seedCart(page, [1, 1], [2, 1]);
  await page.goto("/cart");
  await expect(cartItems(page)).toHaveCount(2);
  await storeUnnoticed(page, cartText([2, 1]));

  await remove(page, "Mug").click();

  await expect(cartItems(page)).toHaveCount(1);
  await expectNoToast(page);
});

test("a toast disappears after 4 seconds", async ({ page }) => {
  await installClock(page);
  await page.goto("/");
  await expect(addButton(page, "Mug")).toBeEnabled();
  await pauseClock(page);

  await addButton(page, "Mug").click();
  await expect(toast(page)).toHaveText("Mug added to cart");
  await page.clock.runFor(3900);
  await expect(toast(page)).toHaveText("Mug added to cart");
  await page.clock.runFor(200);

  await expect(toast(page)).toHaveText("");
});

test("a new toast replaces the old one at once and stays its own 4 seconds", async ({
  page,
}) => {
  await installClock(page);
  await page.goto("/");
  await expect(addButton(page, "Mug")).toBeEnabled();
  await pauseClock(page);
  await addButton(page, "Mug").click();
  await expect(toast(page)).toHaveText("Mug added to cart");
  await page.clock.runFor(3000);

  await addButton(page, "Teapot").click();

  await expect(toast(page)).toHaveText("Teapot added to cart");
  // Past the end of the first toast.
  await page.clock.runFor(3000);
  await expect(toast(page)).toHaveText("Teapot added to cart");
  await page.clock.runFor(1100);
  await expect(toast(page)).toHaveText("");
});

test("adding the same product again replaces the toast with a new one", async ({
  page,
}) => {
  await installClock(page);
  await page.goto("/");
  await expect(addButton(page, "Mug")).toBeEnabled();
  await pauseClock(page);
  await addButton(page, "Mug").click();
  await expect(toast(page)).toHaveText("Mug added to cart");
  await page.clock.runFor(3000);
  const first = await toast(page).locator("p").elementHandle();

  await addButton(page, "Mug").click();

  // A new element, so that a screen reader announces the same text again.
  await expect
    .poll(() => first!.evaluate((element) => element.isConnected))
    .toBe(false);
  await expect(toast(page)).toHaveText("Mug added to cart");
  await page.clock.runFor(3000);
  await expect(toast(page)).toHaveText("Mug added to cart");
  await page.clock.runFor(1100);
  await expect(toast(page)).toHaveText("");
});

test("a toast does not take focus from the pressed Add button", async ({
  page,
}) => {
  await page.goto("/");

  await addButton(page, "Mug").press("Enter");

  await expect(toast(page)).toHaveText("Mug added to cart");
  await expect(addButton(page, "Mug")).toBeFocused();
});

test.describe("on a phone-sized screen", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test("a toast is on screen after adding the last product in the list", async ({
    page,
  }) => {
    await replaceProducts(
      db,
      [1, 2, 3, 4, 5, 6, 7, 8].map((id) => product(id, `Item ${id}`)),
    );
    await page.goto("/");

    await addButton(page, "Item 8").click();

    await expect(toast(page)).toHaveText("Item 8 added to cart");
    // Otherwise the list fits on the screen and this test shows nothing.
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await expect
      .poll(async () => (await toastTextBox(page)).onScreen)
      .toBe(true);
  });
});

test("a quantity change in the cart shows no toast", async ({ page }) => {
  await seedCart(page, [1, 2]);
  await page.goto("/cart");

  await plus(page, "Mug").click();
  await expect(quantity(page, "Mug")).toHaveText("3");
  await expectNoToast(page);

  await minus(page, "Mug").click();
  await expect(quantity(page, "Mug")).toHaveText("2");
  await expectNoToast(page);
});

test("the catalog tab is titled lastitem-checkout", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveTitle("lastitem-checkout");
});

test("the cart tab is titled Cart | lastitem-checkout", async ({ page }) => {
  await page.goto("/cart");

  await expect(page).toHaveTitle("Cart | lastitem-checkout");
});

test("the browser stores only IDs, quantities, key and the unconfirmed flag", async ({
  page,
}) => {
  await page.goto("/");
  await addButton(page, "Mug").click();
  await expectCount(page, 1);
  await cartLink(page).click();
  await expect(cartItem(page, "Mug")).toContainText("₾19.99");

  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([
    "cart",
  ]);
  expect(await storedCart(page)).toEqual({
    idempotencyKey: expect.stringMatching(UUID_V4),
    orderUnconfirmed: false,
    lines: lines([1, 1]),
  });
});

test("the cart survives a reload", async ({ page }) => {
  await page.goto("/");
  await addButton(page, "Mug").click();
  await expectCount(page, 1);

  await page.reload();
  await expectCount(page, 1);

  await page.goto("/cart");
  await expect(quantity(page, "Mug")).toHaveText("1");
});

test("the key survives reloads, quantity changes and emptying the cart", async ({
  page,
}) => {
  await seedCart(page, [1, 1]);
  await page.goto("/cart");

  await plus(page, "Mug").click();
  await expect(quantity(page, "Mug")).toHaveText("2");
  await page.reload();
  await remove(page, "Mug").click();
  await expect(emptyText(page)).toBeVisible();
  expect(await storedCart(page)).toMatchObject({
    idempotencyKey: KEY,
    lines: [],
  });

  await page.goto("/");
  await addButton(page, "Teapot").click();
  await expectCount(page, 1);
  expect(await storedCart(page)).toMatchObject({ idempotencyKey: KEY });
});

test("the buttons change a quantity by one", async ({ page }) => {
  await seedCart(page, [1, 2]);
  await page.goto("/cart");

  await plus(page, "Mug").click();
  await expect(quantity(page, "Mug")).toHaveText("3");
  await expect(cartItem(page, "Mug")).toContainText("₾59.97");
  await expect(summary(page)).toContainText("₾59.97");
  await expectCount(page, 3);

  await minus(page, "Mug").click();
  await expect(quantity(page, "Mug")).toHaveText("2");
  await expect(summary(page)).toContainText("₾39.98");
  await expectCount(page, 2);
  expect(await storedCart(page)).toMatchObject({ lines: lines([1, 2]) });
});

test("minus is disabled at 1", async ({ page }) => {
  await seedCart(page, [1, 2]);
  await page.goto("/cart");
  await expect(minus(page, "Mug")).toBeEnabled();

  await minus(page, "Mug").click();

  await expect(quantity(page, "Mug")).toHaveText("1");
  await expect(minus(page, "Mug")).toBeDisabled();
});

test("Remove deletes the line", async ({ page }) => {
  await seedCart(page, [1, 4], [2, 1]);
  await page.goto("/cart");

  await remove(page, "Mug").click();

  await expect(cartItems(page)).toHaveCount(1);
  await expect(cartItem(page, "Teapot")).toBeVisible();
  await expect(summary(page)).toContainText("₾45.50");
  await expectCount(page, 1);
  expect(await storedCart(page)).toMatchObject({ lines: lines([2, 1]) });
});

for (const [stock, units, message] of [
  [3, 3, "Only 3 in stock"],
  [15, 10, "Maximum 10 per order"],
  [10, 10, "Only 10 in stock"],
] as const) {
  test(`plus is disabled with ${message} at ${units} units of ${stock}`, async ({
    page,
  }) => {
    await replaceProducts(db, [product(1, "Mug", { stock })]);
    await seedCart(page, [1, units - 1]);
    await page.goto("/cart");
    await expect(plus(page, "Mug")).toBeEnabled();
    await expect(cartItem(page, "Mug")).not.toContainText(message);

    await plus(page, "Mug").click();

    await expect(quantity(page, "Mug")).toHaveText(String(units));
    await expect(plus(page, "Mug")).toBeDisabled();
    await expect(cartItem(page, "Mug")).toContainText(message);
    // Only one of the two reasons is ever shown.
    await expect(cartItem(page, "Mug")).not.toContainText(
      message.startsWith("Only") ? "Maximum 10 per order" : "in stock",
    );
  });
}

test("the cart shows unit price, quantity and subtotal per line, and one total", async ({
  page,
}) => {
  await seedCart(page, [1, 3], [2, 2], [3, 1]);

  await page.goto("/cart");

  await expect(
    page.getByRole("heading", { level: 1, name: "Cart" }),
  ).toBeVisible();
  await expect(cartItems(page)).toHaveCount(3);
  await expect(cartItem(page, "Mug")).toContainText("₾19.99");
  await expect(cartItem(page, "Mug")).toContainText("₾59.97");
  await expect(quantity(page, "Mug")).toHaveText("3");
  await expect(cartItem(page, "Teapot")).toContainText("₾45.50");
  await expect(cartItem(page, "Teapot")).toContainText("₾91.00");
  await expect(quantity(page, "Teapot")).toHaveText("2");
  await expect(cartItem(page, "Rug")).toContainText("₾1,250.00");
  await expect(quantity(page, "Rug")).toHaveText("1");
  await expect(summary(page)).toHaveCount(1);
  await expect(summary(page)).toContainText("Total");
  await expect(summary(page)).toContainText("₾1,400.97");
});

for (const [way, reopen] of [
  [
    "a reload",
    async (page: Page, change: () => Promise<unknown>) => {
      await change();
      await page.reload();
    },
  ],
  [
    "the header link",
    async (page: Page, change: () => Promise<unknown>) => {
      await catalogLink(page).click();
      await expect(productItems(page)).toHaveCount(3);
      await change();
      await cartLink(page).click();
    },
  ],
] as const) {
  test(`opening the cart by ${way} shows current price and stock, with no notice`, async ({
    page,
  }) => {
    await seedCart(page, [1, 2]);
    await page.goto("/cart");
    await expect(cartItem(page, "Mug")).toContainText("₾19.99");

    await reopen(page, () =>
      db
        .update(products)
        .set({ price: 2500, stock: 1 })
        .where(eq(products.id, 1)),
    );

    await expect(cartItem(page, "Mug")).toContainText("₾25.00");
    await expect(cartItem(page, "Mug")).toContainText("Only 1 left");
    await expect(summary(page)).toContainText("₾50.00");
    await expect(page.getByRole("main")).not.toContainText(/changed/i);
  });
}

for (const [stock, units, message, total] of [
  [7, 10, "Only 7 left", "₾199.90"],
  [3, 5, "Only 3 left", "₾99.95"],
  [0, 2, "Out of stock", "₾39.98"],
] as const) {
  test(`${units} units with ${stock} in stock keep their quantity, show ${message} and count`, async ({
    page,
  }) => {
    await replaceProducts(db, [product(1, "Mug", { price: 1999, stock })]);
    await seedCart(page, [1, units]);

    await page.goto("/cart");

    await expect(cartItem(page, "Mug")).toContainText(message);
    await expect(quantity(page, "Mug")).toHaveText(String(units));
    await expect(plus(page, "Mug")).toBeDisabled();
    await expect(cartItem(page, "Mug")).toContainText(total);
    await expect(summary(page)).toContainText(total);
    expect(await storedCart(page)).toMatchObject({ lines: lines([1, units]) });
  });
}

test("the short stock flag goes once the quantity fits the stock", async ({
  page,
}) => {
  await replaceProducts(db, [product(1, "Mug", { stock: 2 })]);
  await seedCart(page, [1, 3]);
  await page.goto("/cart");
  await expect(cartItem(page, "Mug")).toContainText("Only 2 left");

  await minus(page, "Mug").click();

  await expect(quantity(page, "Mug")).toHaveText("2");
  await expect(cartItem(page, "Mug")).not.toContainText("Only 2 left");
});

test("a product that no longer exists is flagged, not counted, and only removable", async ({
  page,
}) => {
  await seedCart(page, [1, 2], [99, 3]);
  await page.goto("/cart");

  const missing = cartItems(page).filter({ hasText: "No longer available" });
  await expect(missing).toHaveCount(1);
  await expect(missing.getByRole("button")).toHaveCount(1);
  await expect(summary(page)).toContainText("₾39.98");

  await missing
    .getByRole("button", { name: "Remove unavailable product", exact: true })
    .click();

  await expect(cartItems(page)).toHaveCount(1);
  await expect(cartItem(page, "Mug")).toBeVisible();
  await expectCount(page, 2);
  expect(await storedCart(page)).toMatchObject({ lines: lines([1, 2]) });
});

for (const [kind, text] of [
  ["unreadable", "{not json"],
  ["partly invalid", cartText([1, 2], [2, 11])],
]) {
  test(`an ${kind === "unreadable" ? "unreadable" : "invalid"} stored cart (${kind}) is replaced by an empty one with a new key`, async ({
    page,
  }) => {
    await storeText(page, text);

    await page.goto("/cart");
    await expect(emptyText(page)).toBeVisible();
    await expectCount(page, 0);

    await page.goto("/");
    await addButton(page, "Mug").click();
    await expectCount(page, 1);
    const cart = await storedCart(page);
    expect(cart.lines).toEqual(lines([1, 1]));
    expect(cart.idempotencyKey).toMatch(UUID_V4);
    expect(cart.idempotencyKey).not.toBe(KEY);
  });
}

test("a cart change in one tab appears in another tab", async ({
  page,
  context,
}) => {
  await seedCart(page, [1, 1]);
  await page.goto("/");
  const other = await context.newPage();
  await other.goto("/cart");
  await expect(quantity(other, "Mug")).toHaveText("1");

  await addButton(page, "Mug").click();

  await expectCount(other, 2);
  await expect(quantity(other, "Mug")).toHaveText("2");
  await expect(summary(other)).toContainText("₾39.98");

  await remove(other, "Mug").click();
  await expectCount(page, 0);
});

test("a product added in one tab appears on the cart page in another", async ({
  page,
  context,
}) => {
  await seedCart(page, [1, 1]);
  await page.goto("/");
  const other = await context.newPage();
  await other.goto("/cart");
  await expect(cartItems(other)).toHaveCount(1);

  await addButton(page, "Teapot").click();

  await expect(cartItem(other, "Teapot")).toContainText("₾45.50");
  await expect(summary(other)).toContainText("₾65.49");
});

const blockStorage = {
  "reading localStorage throws": () => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("blocked", "SecurityError");
      },
    });
  },
  "setItem throws": () => {
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
  },
};

for (const [way, block] of Object.entries(blockStorage)) {
  test(`when ${way}, the cart works until the page is reloaded`, async ({
    page,
  }) => {
    await page.addInitScript(block);
    await page.goto("/");
    await expectCount(page, 0);

    await addButton(page, "Mug").click();
    await expectCount(page, 1);
    await cartLink(page).click();
    await plus(page, "Mug").click();
    await expect(quantity(page, "Mug")).toHaveText("2");
    await catalogLink(page).click();
    await expectCount(page, 2);
    await cartLink(page).click();
    await expect(quantity(page, "Mug")).toHaveText("2");

    await page.reload();

    await expectCount(page, 0);
    await expect(emptyText(page)).toBeVisible();
  });
}

test("the server renders the cart as loading, not empty or zero", async ({
  page,
  request,
}) => {
  const html = await (await request.get("/cart")).text();
  expect(html).not.toContain("Your cart is empty");
  // "Cart 0", also with tags or React's comments between the two.
  expect(html).not.toMatch(/Cart(?:\s|<[^>]*>)*0(?![\w.])/);

  await page.route("**/*.js", (route) => route.abort());
  await page.goto("/cart");

  await expect(loadingCart(page)).toBeVisible();
  await expect(
    header(page).getByRole("link", { name: "Cart", exact: true }),
  ).toBeVisible();
  await expect(emptyText(page)).toHaveCount(0);
});

test("placeholder lines are shown while prices load, never the empty state", async ({
  page,
}) => {
  await seedCart(page, [1, 2]);
  // Records an empty state or a zero count, however briefly it is on screen.
  await page.addInitScript(() => {
    const seen = window as Window & { flashed?: boolean };
    seen.flashed = false;
    new MutationObserver(() => {
      const link = document.querySelector<HTMLElement>(
        'header a[href="/cart"]',
      );
      const name = link?.getAttribute("aria-label") ?? link?.innerText ?? "";
      const empty = document.body?.innerText.includes("Your cart is empty");
      if (empty || /\b0\b/.test(name)) seen.flashed = true;
    }).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
  });
  const held = await holdPrices(page);

  await page.goto("/cart");

  await expect(loadingCart(page)).toBeVisible();
  await expectCount(page, 2);
  await expect(emptyText(page)).toHaveCount(0);
  await expect(cartList(page)).toBeHidden();
  await expect(summary(page)).toBeHidden();

  held.release();

  await expect(cartItem(page, "Mug")).toBeVisible();
  await expect(loadingCart(page)).toBeHidden();
  expect(
    await page.evaluate(
      () => (window as Window & { flashed?: boolean }).flashed,
    ),
  ).toBe(false);
});

test("reopening a cart that was empty never shows the empty state first", async ({
  page,
}) => {
  await page.goto("/");
  await cartLink(page).click();
  await expect(emptyText(page)).toBeVisible();
  await catalogLink(page).click();
  await addButton(page, "Mug").click();
  await expectCount(page, 1);
  // Runs after every change to the page, before the browser paints it.
  await page.evaluate(() => {
    const seen = window as Window & { flashed?: boolean };
    seen.flashed = false;
    new MutationObserver(() => {
      // innerText leaves out pages that are hidden.
      if (document.body.innerText.includes("Your cart is empty")) {
        seen.flashed = true;
      }
    }).observe(document, { subtree: true, childList: true, attributes: true });
  });

  await cartLink(page).click();

  await expect(cartItem(page, "Mug")).toBeVisible();
  expect(
    await page.evaluate(
      () => (window as Window & { flashed?: boolean }).flashed,
    ),
  ).toBe(false);
});

test("reopening the cart shows no old price while the new one loads", async ({
  page,
}) => {
  await seedCart(page, [1, 1]);
  await page.goto("/cart");
  await expect(cartItem(page, "Mug")).toContainText("₾19.99");
  await catalogLink(page).click();
  await expect(productItems(page)).toHaveCount(3);
  await db.update(products).set({ price: 2500 }).where(eq(products.id, 1));
  const held = await holdPrices(page);

  await cartLink(page).click();

  await expect.poll(() => held.requests).toBe(1);
  await expect(loadingCart(page)).toBeVisible();
  await expect(cartList(page)).toBeHidden();

  held.release();
  await expect(cartItem(page, "Mug")).toContainText("₾25.00");
});

test("a product added while prices load replaces the outdated request", async ({
  page,
  context,
}) => {
  await seedCart(page, [1, 1]);
  const held = await holdPrices(page);
  await page.goto("/cart");
  await expect.poll(() => held.requests).toBe(1);

  const other = await context.newPage();
  await other.goto("/");
  await addButton(other, "Teapot").click();

  await expect.poll(() => held.requests).toBe(2);
  await expect(loadingCart(page)).toBeVisible();
  await expect(loadError(page)).toBeHidden();

  held.release();
  await expect(cartItems(page)).toHaveCount(2);
  await expect(loadError(page)).toBeHidden();
});

test("removing a line without a connection keeps the other lines", async ({
  page,
}) => {
  await seedCart(page, [1, 1], [2, 1]);
  await page.goto("/cart");
  await expect(cartItems(page)).toHaveCount(2);
  await page.route("**/api/products*", (route) => route.abort());
  const failed = page.waitForEvent("requestfailed");

  await remove(page, "Mug").click();
  await failed;

  await expect(cartItems(page)).toHaveCount(1);
  await expect(summary(page)).toContainText("₾45.50");
  await expect(loadError(page)).toBeHidden();
});

test("an empty cart says Your cart is empty and links to the catalog", async ({
  page,
}) => {
  await page.goto("/cart");

  await expect(emptyText(page)).toBeVisible();
  await expect(page.getByRole("main").getByRole("link")).toHaveAttribute(
    "href",
    "/",
  );
  await expect(cartList(page)).toBeHidden();
  await expect(summary(page)).toBeHidden();
  await expect(loadingCart(page)).toBeHidden();
});

for (const failure of ["a server error", "a lost connection"]) {
  test(`after ${failure} the cart shows a message, and Retry loads it`, async ({
    page,
  }) => {
    await seedCart(page, [1, 2]);
    await page.route("**/api/products*", (route) =>
      failure === "a server error"
        ? route.fulfill({ status: 500 })
        : route.abort(),
    );

    await page.goto("/cart");

    await expect(loadError(page)).toBeVisible();
    await expect(cartList(page)).toBeHidden();
    await expect(summary(page)).toBeHidden();
    await expect(emptyText(page)).toHaveCount(0);

    await page.unroute("**/api/products*");
    await button(page, "Retry").click();

    await expect(cartItem(page, "Mug")).toBeVisible();
    await expect(summary(page)).toContainText("₾39.98");
    await expect(loadError(page)).toBeHidden();
  });
}

test("/api/products returns name, price and stock, uncached", async ({
  request,
}) => {
  const response = await request.get("/api/products?ids=2,1");

  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toBe("no-store");
  const body: { products: { id: number }[] } = await response.json();
  body.products.sort((a, b) => a.id - b.id);
  expect(body).toEqual({
    products: [
      { id: 1, name: "Mug", price: 1999, stock: 15 },
      { id: 2, name: "Teapot", price: 4550, stock: 10 },
    ],
  });
});

test("/api/products reads price and stock on every request", async ({
  request,
}) => {
  await request.get("/api/products?ids=1");
  await db
    .update(products)
    .set({ price: 2500, stock: 1 })
    .where(eq(products.id, 1));

  const response = await request.get("/api/products?ids=1");

  expect(await response.json()).toEqual({
    products: [{ id: 1, name: "Mug", price: 2500, stock: 1 }],
  });
});

test("/api/products leaves unknown ids out", async ({ request }) => {
  const response = await request.get("/api/products?ids=99,2147483647");

  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ products: [] });
});

const idList = (length: number) =>
  Array.from({ length }, (_, index) => index + 1).join(",");

test("/api/products accepts 50 ids", async ({ request }) => {
  const response = await request.get(`/api/products?ids=${idList(50)}`);

  expect(response.status()).toBe(200);
});

for (const [kind, query] of [
  ["no ids", ""],
  ["empty ids", "?ids="],
  ["a non-numeric id", "?ids=abc"],
  ["one bad id among good ones", "?ids=1,abc"],
  ["id zero", "?ids=0"],
  ["a negative id", "?ids=-1"],
  ["a fractional id", "?ids=1.5"],
  ["an id beyond a Postgres integer", "?ids=3000000000"],
  ["51 ids", `?ids=${idList(51)}`],
]) {
  test(`/api/products rejects ${kind} as invalid_request`, async ({
    request,
  }) => {
    const response = await request.get(`/api/products${query}`);

    expect(response.status()).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid_request" });
  });
}
