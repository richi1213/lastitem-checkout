import type { Database } from "@/db/client";
import { products } from "@/db/schema";
import { seedProducts } from "@/db/seed";

// Seeding alone never resets a changed product, so empty the table first.
export async function reseedProducts(db: Database) {
  await db.delete(products);
  await seedProducts(db);
}
