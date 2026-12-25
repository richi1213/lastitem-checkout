import { eq } from "drizzle-orm";
import { beforeEach, expect, test } from "vitest";
import { getDb } from "@/db/client";
import { getOrder } from "@/db/orders";
import { orderItems, orders, products } from "@/db/schema";
import { clearOrders, product, replaceProducts } from "../support/shop";

const CREATED_AT = new Date("2026-01-01T21:30:00Z");

beforeEach(async () => {
  await clearOrders(getDb());
  await replaceProducts(getDb(), [
    product(1, "Mug", { price: 1999 }),
    product(2, "Apron", { price: 500 }),
  ]);
});

type Item = [
  productId: number,
  productName: string,
  unitPrice: number,
  quantity: number,
];

async function storeOrder(...items: Item[]) {
  const [{ id }] = await getDb()
    .insert(orders)
    .values({ idempotencyKey: crypto.randomUUID(), createdAt: CREATED_AT })
    .returning({ id: orders.id });
  await getDb()
    .insert(orderItems)
    .values(
      items.map(([productId, productName, unitPrice, quantity]) => ({
        orderId: id,
        productId,
        productName,
        unitPrice,
        quantity,
      })),
    );
  return id;
}

const mugs: Item = [1, "Mug", 1999, 3];
const aprons: Item = [2, "Apron", 500, 2];

test("returns the order's ID, status, time, lines with subtotals and total", async () => {
  const id = await storeOrder(mugs, aprons);

  expect(await getOrder(getDb(), id)).toEqual({
    id,
    status: "confirmed",
    createdAt: CREATED_AT,
    items: [
      {
        productId: 1,
        name: "Mug",
        unitPrice: 1999,
        quantity: 3,
        subtotal: 5997,
      },
      {
        productId: 2,
        name: "Apron",
        unitPrice: 500,
        quantity: 2,
        subtotal: 1000,
      },
    ],
    total: 6997,
  });
});

test("lists the lines by product ID", async () => {
  const id = await storeOrder([3, "Teapot", 4550, 1], mugs, aprons);

  const order = await getOrder(getDb(), id);

  expect(order?.items.map((item) => item.productId)).toEqual([1, 2, 3]);
});

test("returns only the lines of the order asked for", async () => {
  const id = await storeOrder(mugs);
  await storeOrder(aprons);

  expect(await getOrder(getDb(), id)).toMatchObject({
    id,
    items: [{ productId: 1 }],
    total: 5997,
  });
});

test("keeps names and prices after the products change or are deleted", async () => {
  const id = await storeOrder(mugs, aprons);
  const placed = await getOrder(getDb(), id);

  await getDb()
    .update(products)
    .set({ name: "Cup", price: 2500 })
    .where(eq(products.id, 1));
  await getDb().delete(products).where(eq(products.id, 2));

  expect(await getOrder(getDb(), id)).toEqual(placed);
  expect(placed).toMatchObject({
    items: [
      { name: "Mug", unitPrice: 1999 },
      { name: "Apron", unitPrice: 500 },
    ],
  });
});

test("returns null for an unknown ID", async () => {
  await storeOrder(mugs);

  expect(await getOrder(getDb(), crypto.randomUUID())).toBeNull();
});
