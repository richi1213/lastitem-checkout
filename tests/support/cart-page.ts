import { expect, type Page } from "@playwright/test";

export const KEY = "9f1c2e4a-7b3d-4c8e-a1f0-5d6b7c8e9f01";
export const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const header = (page: Page) => page.getByRole("banner");

export const cartLink = (page: Page) =>
  header(page).getByRole("link", { name: /^Cart/ });

export const catalogLink = (page: Page) =>
  header(page).getByRole("link", { name: "Catalog", exact: true });

export const expectCount = (page: Page, count: number) =>
  expect(
    header(page).getByRole("link", { name: `Cart ${count}`, exact: true }),
  ).toBeVisible();

export const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

export const addButton = (page: Page, name: string) =>
  button(page, `Add ${name} to cart`);
export const plus = (page: Page, name: string) =>
  button(page, `Increase quantity of ${name}`);
export const minus = (page: Page, name: string) =>
  button(page, `Decrease quantity of ${name}`);
export const remove = (page: Page, name: string) =>
  button(page, `Remove ${name}`);

// getByLabel and getByText also match the hidden earlier pages.
export const quantity = (page: Page, name: string) =>
  page
    .getByLabel(`Quantity of ${name}`, { exact: true })
    .filter({ visible: true });

export const emptyText = (page: Page) =>
  page.getByText("Your cart is empty").filter({ visible: true });

export const cartList = (page: Page) =>
  page.getByRole("list", { name: "Cart items", exact: true });

export const cartItems = (page: Page) => cartList(page).getByRole("listitem");

export const cartItem = (page: Page, name: string) =>
  cartItems(page).filter({
    has: page.getByRole("heading", { name, exact: true }),
  });

export const summary = (page: Page) =>
  page.getByRole("region", { name: "Summary" });

export const lines = (...pairs: [number, number][]) =>
  pairs.map(([productId, quantity]) => ({ productId, quantity }));

export function cartText(...pairs: [number, number][]) {
  return JSON.stringify({
    idempotencyKey: KEY,
    orderUnconfirmed: false,
    lines: lines(...pairs),
  });
}

// Loads a page first, so the next navigation starts with the cart in place.
export async function storeText(page: Page, text: string) {
  await page.goto("/");
  await expectCount(page, 0);
  await page.evaluate((value) => localStorage.setItem("cart", value), text);
}

export const seedCart = (page: Page, ...pairs: [number, number][]) =>
  storeText(page, cartText(...pairs));

export const storedCart = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("cart") ?? "null"));

// Keeps price requests waiting until release() is called.
export async function holdPrices(page: Page) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  const held = { requests: 0, release };
  await page.route("**/api/products*", async (route) => {
    held.requests += 1;
    await released;
    // The page may have cancelled the request by now.
    await route.continue().catch(() => {});
  });
  return held;
}
