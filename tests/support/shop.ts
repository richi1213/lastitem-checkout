import type { Page } from "@playwright/test";
import { sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { orderItems, orders, products } from "@/db/schema";

export async function clearOrders(db: Database) {
  await db.delete(orderItems);
  await db.delete(orders);
}

// The database itself then fails late in the checkout transaction.
export async function refuseOrderItems(db: Database) {
  await db.execute(
    sql`alter table order_items add constraint order_items_refused check (false) not valid`,
  );
}

// "if exists": also called from hooks, where nothing may have been added.
export async function allowOrderItems(db: Database) {
  await db.execute(
    sql`alter table order_items drop constraint if exists order_items_refused`,
  );
}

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
