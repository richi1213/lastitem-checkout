import { expect, test, type Page } from "@playwright/test";
import { eq, sql } from "drizzle-orm";
import { Client } from "pg";
import { createDb } from "@/db/client";
import { products } from "@/db/schema";
import { reseedProducts } from "../support/reseed-products";

// Not getDb(): here DATABASE_URL is the development database.
const connectionString = process.env.TEST_DATABASE_URL!;
let db: ReturnType<typeof createDb>;
// Holds the table lock of the loading state test.
let locker: Client | undefined;

test.beforeAll(() => {
  db = createDb(connectionString);
});

test.beforeEach(async () => {
  await reseedProducts(db);
});

// In a hook, not in the tests, so it also runs after a timeout.
test.afterEach(async () => {
  await locker?.end();
  locker = undefined;
  await db.execute(
    sql`alter table if exists products_hidden rename to products`,
  );
});

test.afterAll(async () => {
  await reseedProducts(db);
  await db.$client.end();
});

function product(id: number, name: string, overrides = {}) {
  return {
    id,
    name,
    description: `About ${name}`,
    price: 500,
    stock: 10,
    ...overrides,
  };
}

async function replaceProducts(rows: (typeof products.$inferInsert)[]) {
  await db.delete(products);
  await db.insert(products).values(rows);
}

const productList = (page: Page) =>
  page.getByRole("list", { name: "Products", exact: true });

const productItems = (page: Page) => productList(page).getByRole("listitem");

const productItem = (page: Page, name: string) =>
  productItems(page).filter({
    has: page.getByRole("heading", { name, exact: true }),
  });

const loadingPlaceholder = (page: Page) =>
  page.getByRole("status", { name: "Loading products" });

// Next.js has an alert of its own, so pick ours by its text.
const loadError = (page: Page) =>
  page
    .getByRole("alert")
    .filter({ hasText: "We could not load the products." });

test("the header links to the catalog and the cart", async ({ page }) => {
  await page.goto("/");

  const header = page.getByRole("banner");
  await expect(
    header.getByRole("link", { name: "Catalog", exact: true }),
  ).toHaveAttribute("href", "/");
  // Not exact: the name gains a unit count later.
  await expect(header.getByRole("link", { name: /^Cart/ })).toHaveAttribute(
    "href",
    "/cart",
  );
});

test("the catalog lists every seeded product", async ({ page }) => {
  await page.goto("/");

  await expect(
    page.getByRole("heading", { level: 1, name: "Catalog" }),
  ).toBeVisible();
  await expect(productItems(page)).toHaveCount(8);
});

test("products are listed by name in alphabetical order", async ({ page }) => {
  await replaceProducts([
    product(2, "cherry"),
    product(3, "apple"),
    product(1, "Banana"),
  ]);

  await page.goto("/");

  await expect(productItems(page).getByRole("heading")).toHaveText([
    "apple",
    "Banana",
    "cherry",
  ]);
});

test("each product is shown with its description and price", async ({
  page,
}) => {
  await replaceProducts([
    product(1, "Mug", { description: "Holds tea", price: 1999 }),
    product(2, "Teapot", { description: "Pours tea", price: 125000 }),
  ]);

  await page.goto("/");

  await expect(productItem(page, "Mug")).toContainText("Holds tea");
  await expect(productItem(page, "Mug")).toContainText("₾19.99");
  await expect(productItem(page, "Teapot")).toContainText("Pours tea");
  await expect(productItem(page, "Teapot")).toContainText("₾1,250.00");
});

test("a product with no stock is listed", async ({ page }) => {
  await replaceProducts([product(1, "Mug", { stock: 0 })]);

  await page.goto("/");

  await expect(productItem(page, "Mug")).toBeVisible();
});

test("stock text is Out of stock at 0, Only N left from 1 to 5, nothing above", async ({
  page,
}) => {
  await replaceProducts([
    product(1, "None", { stock: 0 }),
    product(2, "One", { stock: 1 }),
    product(3, "Five", { stock: 5 }),
    product(4, "Six", { stock: 6 }),
  ]);

  await page.goto("/");

  await expect(productItem(page, "None")).toContainText("Out of stock");
  await expect(productItem(page, "One")).toContainText("Only 1 left");
  await expect(productItem(page, "Five")).toContainText("Only 5 left");
  await expect(productItem(page, "Six")).toBeVisible();
  await expect(productItem(page, "Six")).not.toContainText(
    /Only \d+ left|Out of stock/,
  );
});

test("a stock change in the database shows after a reload", async ({
  page,
}) => {
  await replaceProducts([product(1, "Mug")]);
  await page.goto("/");
  await expect(productItem(page, "Mug")).toBeVisible();
  await expect(productItem(page, "Mug")).not.toContainText(/Only \d+ left/);

  await db.update(products).set({ stock: 2 }).where(eq(products.id, 1));
  await page.reload();
  await expect(productItem(page, "Mug")).toContainText("Only 2 left");

  await db.update(products).set({ stock: 0 }).where(eq(products.id, 1));
  await page.reload();
  await expect(productItem(page, "Mug")).toContainText("Out of stock");
});

test("a placeholder list is shown while products load", async ({ page }) => {
  // The lock makes the server's query wait until the commit below.
  locker = new Client({ connectionString });
  await locker.connect();
  await locker.query("begin");
  await locker.query("lock table products in access exclusive mode");

  // The page is streamed and cannot finish loading while the table is locked.
  await page.goto("/", { waitUntil: "commit" });

  await expect(loadingPlaceholder(page)).toBeVisible();
  await expect(productList(page)).toBeHidden();
  await expect(page.getByText("No products yet")).toBeHidden();

  await locker.query("commit");

  await expect(productItems(page)).toHaveCount(8);
  await expect(loadingPlaceholder(page)).toBeHidden();
});

test("an empty catalog says No products yet", async ({ page }) => {
  await db.delete(products);

  await page.goto("/");

  await expect(page.getByText("No products yet")).toBeVisible();
  await expect(productItems(page)).toHaveCount(0);
});

test("a failed load shows a message, and Retry loads the products", async ({
  page,
}) => {
  await db.execute(sql`alter table products rename to products_hidden`);

  await page.goto("/");

  await expect(loadError(page)).toBeVisible();
  await expect(page.getByText("No products yet")).toBeHidden();
  const retry = page.getByRole("button", { name: "Retry" });
  await expect(retry).toBeVisible();

  await db.execute(sql`alter table products_hidden rename to products`);
  await retry.click();

  await expect(productItems(page)).toHaveCount(8);
  await expect(loadError(page)).toBeHidden();
});
