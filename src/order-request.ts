import { z } from "zod";
import {
  hasUniqueProducts,
  MAX_LINES,
  productIdSchema,
  quantitySchema,
} from "@/cart";

// Strict: a request that carries its own prices or names is rejected, not
// silently stripped.
export const orderRequestSchema = z.strictObject({
  idempotencyKey: z.uuidv4(),
  // 0 is valid: the cart shows it when none of its products exist any more.
  expectedTotal: z.int().nonnegative(),
  lines: z
    .array(
      z.strictObject({ productId: productIdSchema, quantity: quantitySchema }),
    )
    .min(1)
    .max(MAX_LINES)
    .refine(hasUniqueProducts),
});

export type OrderRequest = z.infer<typeof orderRequestSchema>;
