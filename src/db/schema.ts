import { sql } from "drizzle-orm";
import {
  check,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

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

// The total is not stored: it is the sum of the items, which never change.
export const orders = pgTable(
  "orders",
  {
    id: uuid().primaryKey().defaultRandom(),
    idempotencyKey: uuid("idempotency_key").notNull().unique(),
    status: text().notNull().default("confirmed"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check("orders_status_confirmed", sql`${table.status} = 'confirmed'`),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    // Not a foreign key: a product can be deleted, its orders stay as they were.
    productId: integer("product_id").notNull(),
    // Name and price (in tetri) when the order was placed.
    productName: text("product_name").notNull(),
    unitPrice: integer("unit_price").notNull(),
    quantity: integer().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.orderId, table.productId] }),
    check("order_items_unit_price_positive", sql`${table.unitPrice} > 0`),
    check(
      "order_items_quantity_in_range",
      sql`${table.quantity} between 1 and 10`,
    ),
  ],
);
