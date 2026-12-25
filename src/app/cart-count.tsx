"use client";

import { countUnits } from "@/cart";
import { useCart } from "./cart-store";

export function CartCount() {
  const cart = useCart();
  // The width is reserved, so the link does not move when the count appears.
  return (
    <span className="inline-block min-w-[2ch] text-right tabular-nums">
      {cart && countUnits(cart)}
    </span>
  );
}
