"use client";

import { addUnit, limitReason } from "@/cart";
import { updateCart, useCart } from "./cart-store";

export function AddButton({
  productId,
  name,
  stock,
}: {
  productId: number;
  name: string;
  stock: number;
}) {
  const cart = useCart();
  const line = cart?.lines.find((each) => each.productId === productId);
  const reason = limitReason(line?.quantity ?? 0, stock);
  const unavailable = stock === 0 || reason !== null;

  return (
    <>
      <button
        type="button"
        aria-label={`Add ${name} to cart`}
        disabled={cart === null || unavailable}
        onClick={() => updateCart((current) => addUnit(current, productId))}
        // Not `disabled:`, or every button would flash grey while the cart loads.
        className={`rounded-md px-5 py-2 font-medium ${
          unavailable
            ? "cursor-not-allowed bg-thread text-muted"
            : "cursor-pointer bg-cloth text-white hover:bg-ink"
        }`}
      >
        Add
      </button>
      {reason && <p className="text-sm text-muted">{reason}</p>}
    </>
  );
}
