import { sql } from "drizzle-orm";
import { beforeEach, expect, test } from "vitest";
import { getDb } from "@/db/client";
import { listProducts } from "@/db/products";
import { products } from "@/db/schema";

beforeEach(async () => {
  await getDb().delete(products);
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

async function listedNames() {
  return (await listProducts(getDb())).map((row) => row.name);
}

test("lists each product with its description, price and stock", async () => {
  const mug = product(7, "Mug", {
    description: "Holds tea",
    price: 1999,
    stock: 3,
  });
  await getDb().insert(products).values(mug);

  expect(await listProducts(getDb())).toEqual([mug]);
});

test("lists products alphabetically, not by id or insertion order", async () => {
  // Neither ids nor insertion order, forwards or backwards, give the answer.
  await getDb()
    .insert(products)
    .values([product(2, "Teapot"), product(3, "Apron"), product(1, "Mug")]);

  expect(await listedNames()).toEqual(["Apron", "Mug", "Teapot"]);
});

test("ignores letter case when ordering by name", async () => {
  await getDb()
    .insert(products)
    .values([product(2, "cherry"), product(3, "apple"), product(1, "Banana")]);

  expect(await listedNames()).toEqual(["apple", "Banana", "cherry"]);
});

test("lists products that are out of stock", async () => {
  await getDb()
    .insert(products)
    .values([product(1, "Apron", { stock: 0 }), product(2, "Mug")]);

  expect(await listedNames()).toEqual(["Apron", "Mug"]);
});

test("returns an empty list when there are no products", async () => {
  expect(await listProducts(getDb())).toEqual([]);
});

test("returns the stock that is in the database at each call", async () => {
  await getDb().insert(products).values(product(1, "Mug"));
  expect((await listProducts(getDb()))[0].stock).toBe(10);

  // Changed behind the app's back, as another process would.
  await getDb().execute(sql`update products set stock = 2 where id = 1`);

  expect((await listProducts(getDb()))[0].stock).toBe(2);
});

// 23514 is Postgres check_violation: any other failure must not pass.
test.each([0, -1])("the database rejects a price of %i", async (price) => {
  await expect(
    getDb()
      .insert(products)
      .values(product(1, "Mug", { price })),
  ).rejects.toMatchObject({ cause: { code: "23514" } });
});

test("the database rejects negative stock", async () => {
  await expect(
    getDb()
      .insert(products)
      .values(product(1, "Mug", { stock: -1 })),
  ).rejects.toMatchObject({ cause: { code: "23514" } });
});

test("the database accepts the smallest price and zero stock", async () => {
  const smallest = product(1, "Mug", { price: 1, stock: 0 });
  await getDb().insert(products).values(smallest);

  expect(await listProducts(getDb())).toEqual([smallest]);
});
