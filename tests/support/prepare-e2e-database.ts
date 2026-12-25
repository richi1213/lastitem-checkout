import { createDb } from "@/db/client";
import prepareTestDatabase from "./prepare-test-database";
import { reseedProducts } from "./reseed-products";

// Gives every browser test run the same products and stock.
export default async function prepareE2eDatabase() {
  await prepareTestDatabase();

  // Not getDb(): in Playwright, DATABASE_URL is the development database.
  const db = createDb(process.env.TEST_DATABASE_URL!);
  try {
    await reseedProducts(db);
  } finally {
    await db.$client.end();
  }
}
