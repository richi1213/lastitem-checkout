import { useRouter } from "next/navigation";
import { startTransition, useLayoutEffect, useState } from "react";
import { hasSameLines, settleOrder, startOrder, type Cart } from "@/cart";
import type { OrderRequest } from "@/order-request";
import { parseOrderResponse, type OrderResult } from "@/order-response";
import { updateCart } from "../cart-store";

// An order that did not go through.
export type FailedOrder = {
  // The cart once the answer had arrived.
  cart: Cart;
  // The total the buyer saw. Null when the cart was changed while the order was
  // being sent, because the new total then says nothing about prices.
  seenTotal: number | null;
  // Null when no usable answer arrived.
  error: Extract<OrderResult, { error: string }> | null;
};

async function sendOrder(order: OrderRequest): Promise<OrderResult | null> {
  try {
    const response = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(order),
    });
    return parseOrderResponse(await response.json());
  } catch {
    return null;
  }
}

export function usePlaceOrder() {
  const router = useRouter();
  // The cart as it was sent. It stays on screen until the order is settled.
  const [placing, setPlacing] = useState<Cart | null>(null);
  const [failed, setFailed] = useState<FailedOrder | null>(null);

  // Next.js hides this page instead of unmounting it. A message about an old
  // attempt must not be there when the cart is reopened.
  useLayoutEffect(() => () => setFailed(null), []);

  async function placeOrder(
    cart: Cart,
    total: number,
    reloadProducts: () => void,
  ) {
    const { idempotencyKey: key, lines } = cart;
    // Never null in a cart with lines.
    if (key === null) return;

    setPlacing(cart);
    setFailed(null);
    updateCart((current) => startOrder(current, key));
    const result = await sendOrder({
      idempotencyKey: key,
      expectedTotal: total,
      lines,
    });
    const settled = updateCart((current) => settleOrder(current, cart, result));

    if (result && !("error" in result)) {
      // One transition, so the emptied cart never shows before the confirmation.
      startTransition(() => {
        router.push(`/orders/${result.orderId}`);
        setPlacing(null);
      });
      return;
    }

    setPlacing(null);
    setFailed({
      cart: settled,
      seenTotal: hasSameLines(settled.lines, lines) ? total : null,
      error: result,
    });
    // Every 409 means that the buyer saw something outdated (RES-2).
    if (
      result?.error === "key_already_used" ||
      result?.error === "items_unavailable" ||
      result?.error === "price_changed"
    ) {
      reloadProducts();
    }
  }

  return { placing, failed, placeOrder };
}
