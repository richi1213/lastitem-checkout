import { sql } from "drizzle-orm";
import { check, integer, pgTable, text } from "drizzle-orm/pg-core";

export const products = pgTable(
  "products",
  {
    // Set by the seed, not generated.
    id: integer().primaryKey(),
    name: text().notNull(),
    description: text().notNull(),
    // In tetri.
    price: integer().notNull(),
    stock: integer().notNull(),
  },
  (table) => [
    check("products_price_positive", sql`${table.price} > 0`),
    check("products_stock_not_negative", sql`${table.stock} >= 0`),
  ],
);
