import { sql } from "drizzle-orm";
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
