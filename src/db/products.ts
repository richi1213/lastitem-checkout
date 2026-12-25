import { inArray, sql } from "drizzle-orm";
import type { Database } from "./client";
import { products } from "./schema";

export async function listProducts(db: Database) {
  return db
    .select()
    .from(products)
    .orderBy(
      // The database's default collation puts "apple" after "Banana".
      sql`${products.name} collate "und-x-icu"`,
      products.id,
    );
}

// Unknown IDs are left out.
export async function listProductsByIds(db: Database, ids: number[]) {
  return db
    .select({
      id: products.id,
      name: products.name,
      price: products.price,
      stock: products.stock,
    })
    .from(products)
    .where(inArray(products.id, ids));
}
