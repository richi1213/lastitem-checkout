import type { Page } from "@playwright/test";
import type { Database } from "@/db/client";
import { products } from "@/db/schema";

export function product(id: number, name: string, overrides = {}) {
  return {
    id,
    name,
    description: `About ${name}`,
    price: 500,
    stock: 10,
    ...overrides,
  };
}

export async function replaceProducts(
  db: Database,
  rows: (typeof products.$inferInsert)[],
) {
  await db.delete(products);
  await db.insert(products).values(rows);
}

export const productList = (page: Page) =>
  page.getByRole("list", { name: "Products", exact: true });

export const productItems = (page: Page) =>
  productList(page).getByRole("listitem");

export const productItem = (page: Page, name: string) =>
  productItems(page).filter({
    has: page.getByRole("heading", { name, exact: true }),
  });
