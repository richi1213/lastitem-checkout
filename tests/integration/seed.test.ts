import { eq } from "drizzle-orm";
import { beforeEach, expect, test } from "vitest";
import { getDb } from "@/db/client";
import { products } from "@/db/schema";
import { seedProducts } from "@/db/seed";

beforeEach(async () => {
  await getDb().delete(products);
});

function allRows() {
  return getDb().select().from(products).orderBy(products.id);
}

async function seededRows() {
  await seedProducts(getDb());
  return allRows();
}

test("seeds 8 products", async () => {
  expect(await seededRows()).toHaveLength(8);
});

test.each([0, 1, 3])("seeds a product with stock %i", async (stock) => {
  const rows = await seededRows();
  expect(rows.some((row) => row.stock === stock)).toBe(true);
});

test("seeds a product with stock above 10", async () => {
  const rows = await seededRows();
  expect(rows.some((row) => row.stock > 10)).toBe(true);
});

test("seeds a product that costs 1999 tetri", async () => {
  const rows = await seededRows();
  expect(rows.some((row) => row.price === 1999)).toBe(true);
});

test("seeding again adds no duplicates", async () => {
  const before = await seededRows();
  await seedProducts(getDb());

  expect(await allRows()).toEqual(before);
});

test("seeding again does not change an existing product", async () => {
  const [first] = await seededRows();
  const changed = {
    ...first,
    name: "Renamed by hand",
    price: first.price + 1,
    stock: first.stock + 7,
  };
  await getDb().update(products).set(changed).where(eq(products.id, first.id));

  await seedProducts(getDb());

  const rows = await allRows();
  expect(rows).toHaveLength(8);
  expect(rows[0]).toEqual(changed);
});

test("seeding again adds back a missing product", async () => {
  const before = await seededRows();
  await getDb().delete(products).where(eq(products.id, before[0].id));

  await seedProducts(getDb());

  expect(await allRows()).toEqual(before);
});
