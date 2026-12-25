import { eq, inArray, sql } from "drizzle-orm";
import { hasSameLines } from "@/cart";
import type { OrderRequest } from "@/order-request";
import type { Database } from "./client";
import { orderItems, orders, products } from "./schema";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Lines = OrderRequest["lines"];

type Rejection =
  | {
      error: "items_unavailable";
      // Null when the product does not exist.
      items: { productId: number; available: number | null }[];
    }
  | { error: "price_changed"; total: number };

type PlaceOrderResult =
  | { created: boolean; orderId: string }
  | { error: "key_already_used"; orderId: string }
  | Rejection;

// Thrown inside the transaction, so that a rejection rolls everything back.
class OrderRejected extends Error {
  constructor(readonly rejection: Rejection) {
    super(rejection.error);
  }
}

// The order of the steps matters: see docs/decisions/0002-checkout-transaction.md.
export async function placeOrder(
  db: Database,
  request: OrderRequest,
): Promise<PlaceOrderResult> {
  try {
    return await db.transaction(
      async (tx) => {
        // A simultaneous request with the same key waits here for this one.
        const [order] = await tx
          .insert(orders)
          .values({ idempotencyKey: request.idempotencyKey })
          .onConflictDoNothing({ target: orders.idempotencyKey })
          .returning({ id: orders.id });
        if (!order) return findExistingOrder(tx, request);

        const items = await lockItems(tx, request);
        await lowerStock(tx, request.lines);
        await tx
          .insert(orderItems)
          .values(items.map((item) => ({ ...item, orderId: order.id })));
        return { created: true, orderId: order.id };
      },
      // Each statement must see what was committed while it waited for a lock.
      { isolationLevel: "read committed" },
    );
  } catch (error) {
    if (error instanceof OrderRejected) return error.rejection;
    throw error;
  }
}

// Null when there is no such order.
export async function getOrder(db: Database, id: string) {
  const rows = await db
    .select({
      status: orders.status,
      createdAt: orders.createdAt,
      productId: orderItems.productId,
      name: orderItems.productName,
      unitPrice: orderItems.unitPrice,
      quantity: orderItems.quantity,
    })
    .from(orders)
    .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
    .where(eq(orders.id, id))
    .orderBy(orderItems.productId);
  if (rows.length === 0) return null;

  const { status, createdAt } = rows[0];
  const items = rows.map(({ productId, name, unitPrice, quantity }) => ({
    productId,
    name,
    unitPrice,
    quantity,
    subtotal: unitPrice * quantity,
  }));
  const total = items.reduce((sum, item) => sum + item.subtotal, 0);
  return { id, status, createdAt, items, total };
}

async function findExistingOrder(
  tx: Transaction,
  { idempotencyKey, lines }: OrderRequest,
): Promise<PlaceOrderResult> {
  const ordered = await tx
    .select({
      orderId: orders.id,
      productId: orderItems.productId,
      quantity: orderItems.quantity,
    })
    .from(orders)
    .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
    .where(eq(orders.idempotencyKey, idempotencyKey));

  const { orderId } = ordered[0];
  return hasSameLines(ordered, lines)
    ? { created: false, orderId }
    : { error: "key_already_used", orderId };
}

// Locks the products until the transaction ends, and returns the lines with
// their current names and prices.
async function lockItems(
  tx: Transaction,
  { lines, expectedTotal }: OrderRequest,
) {
  const locked = await tx
    .select()
    .from(products)
    .where(
      inArray(
        products.id,
        lines.map((line) => line.productId),
      ),
    )
    // Every order locks in the same order, so two orders cannot deadlock.
    .orderBy(products.id)
    .for("update");
  const productsById = new Map(locked.map((product) => [product.id, product]));

  const items = [];
  const unavailable = [];
  for (const { productId, quantity } of lines) {
    const product = productsById.get(productId);
    if (!product || product.stock < quantity) {
      unavailable.push({ productId, available: product?.stock ?? null });
    } else {
      items.push({
        productId,
        productName: product.name,
        unitPrice: product.price,
        quantity,
      });
    }
  }
  if (unavailable.length > 0) {
    throw new OrderRejected({ error: "items_unavailable", items: unavailable });
  }

  const total = items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0,
  );
  if (total !== expectedTotal) {
    throw new OrderRejected({ error: "price_changed", total });
  }
  return items;
}

async function lowerStock(tx: Transaction, lines: Lines) {
  const values = sql.join(
    lines.map((line) => sql`(${line.productId}::int, ${line.quantity}::int)`),
    sql`, `,
  );
  const updated = await tx.execute(sql`
    update ${products}
    set stock = ${products.stock} - line.quantity
    from (values ${values}) as line (product_id, quantity)
    where ${products.id} = line.product_id
      and ${products.stock} >= line.quantity
  `);
  // Cannot happen while the rows are locked. If it does, sell nothing.
  if (updated.rowCount !== lines.length) {
    throw new Error("Stock changed while its rows were locked");
  }
}
