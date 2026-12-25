// Not "zod": the browser loads this on every page, and mini is 14 kB smaller gzipped.
import * as z from "zod/mini";

export const MAX_LINES = 50;
const MAX_QUANTITY = 10;

// Postgres integers, so an ID that passes can always be looked up.
export const productIdSchema = z.int32().check(z.positive());

export const quantitySchema = z
  .int()
  .check(z.minimum(1), z.maximum(MAX_QUANTITY));

const cartSchema = z
  .object({
    idempotencyKey: z.nullable(z.uuidv4()),
    // Whether an order was sent and its result never arrived (KEY-7).
    orderUnconfirmed: z.boolean(),
    lines: z
      .array(
        z.object({
          productId: productIdSchema,
          quantity: quantitySchema,
        }),
      )
      .check(z.maxLength(MAX_LINES)),
  })
  .check(
    z.refine(({ lines }) => hasUniqueProducts(lines)),
    z.refine((cart) => cart.lines.length === 0 || cart.idempotencyKey !== null),
  );

export type Cart = z.infer<typeof cartSchema>;
export type CartLine = Cart["lines"][number];

export const cartProductSchema = z.object({
  id: productIdSchema,
  name: z.string(),
  price: z.int(),
  stock: z.int(),
});

export type CartProduct = z.infer<typeof cartProductSchema>;

export type PricedLine = CartLine & {
  // Null when the product no longer exists.
  product: CartProduct | null;
  subtotal: number | null;
  problem: string | null;
};

// The key is null until the first item is added.
export const emptyCart: Cart = {
  idempotencyKey: null,
  orderUnconfirmed: false,
  lines: [],
};

export function hasUniqueProducts(lines: { productId: number }[]): boolean {
  return new Set(lines.map((line) => line.productId)).size === lines.length;
}

// One invalid part discards the whole cart, and its key with it.
export function parseCart(stored: string | null): Cart {
  if (stored === null) return emptyCart;
  try {
    return cartSchema.parse(JSON.parse(stored));
  } catch {
    return emptyCart;
  }
}

export function addUnit(cart: Cart, productId: number): Cart {
  if (cart.lines.some((line) => line.productId === productId)) {
    return changeQuantity(cart, productId, 1);
  }
  if (cart.lines.length >= MAX_LINES) return cart;
  return {
    ...cart,
    idempotencyKey: cart.idempotencyKey ?? crypto.randomUUID(),
    lines: [...cart.lines, { productId, quantity: 1 }],
  };
}

export function changeQuantity(
  cart: Cart,
  productId: number,
  change: 1 | -1,
): Cart {
  return {
    ...cart,
    lines: cart.lines.map((line) => {
      if (line.productId !== productId) return line;
      const quantity = line.quantity + change;
      return quantity < 1 || quantity > MAX_QUANTITY
        ? line
        : { ...line, quantity };
    }),
  };
}

export function removeLine(cart: Cart, productId: number): Cart {
  return {
    ...cart,
    lines: cart.lines.filter((line) => line.productId !== productId),
  };
}

export function countUnits(cart: Cart): number {
  return cart.lines.reduce((sum, line) => sum + line.quantity, 0);
}

// Why one more unit cannot be added. Null at stock 0, where the screens already
// say that the product is out of stock.
export function limitReason(quantity: number, stock: number): string | null {
  if (stock === 0) return null;
  if (quantity >= stock) return `Only ${stock} in stock`;
  if (quantity >= MAX_QUANTITY) return `Maximum ${MAX_QUANTITY} per order`;
  return null;
}

export function priceCart(lines: CartLine[], products: CartProduct[]) {
  const productsById = new Map(
    products.map((product) => [product.id, product]),
  );
  const priced = lines.map((line): PricedLine => {
    const product = productsById.get(line.productId);
    if (!product) {
      return {
        ...line,
        product: null,
        subtotal: null,
        problem: "No longer available",
      };
    }
    return {
      ...line,
      product,
      subtotal: product.price * line.quantity,
      problem: shortStockText(line.quantity, product.stock),
    };
  });
  return {
    lines: priced,
    total: priced.reduce((sum, line) => sum + (line.subtotal ?? 0), 0),
  };
}

// Unlike stockText, this names the stock above 5 too.
function shortStockText(quantity: number, stock: number): string | null {
  if (quantity <= stock) return null;
  return stock === 0 ? "Out of stock" : `Only ${stock} left`;
}
