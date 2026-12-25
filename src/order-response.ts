// Not "zod": the browser loads this, and mini is smaller.
import * as z from "zod/mini";

const orderIdSchema = z.uuidv4();

// Strict where only an order ID is expected, so an error code that is not
// listed here never reads as a success.
const responseSchema = z.union([
  z.strictObject({ orderId: orderIdSchema }),
  z.object({ error: z.literal("key_already_used"), orderId: orderIdSchema }),
  z.object({
    error: z.enum([
      "invalid_request",
      "items_unavailable",
      "price_changed",
      "internal_error",
    ]),
  }),
]);

export type OrderResult = z.infer<typeof responseSchema>;

// Null for anything else, such as an error page from a proxy. Whether the order
// was placed is then as unknown as after a lost connection.
export function parseOrderResponse(body: unknown): OrderResult | null {
  const result = responseSchema.safeParse(body);
  return result.success ? result.data : null;
}
