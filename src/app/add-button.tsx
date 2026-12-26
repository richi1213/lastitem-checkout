"use client";

import { addUnit, countUnits, limitReason } from "@/cart";
import { updateCart, useCart } from "./cart-store";
import { showToast } from "./toast";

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

  function add() {
    let added = false;
    updateCart((current) => {
      const next = addUnit(current, productId);
      // Another tab may have reached the limit first.
      added = countUnits(next) > countUnits(current);
      return next;
    });
    if (added) showToast(`${name} added to cart`);
  }

  return (
    <>
      <button
        type="button"
        aria-label={`Add ${name} to cart`}
        disabled={cart === null || unavailable}
        onClick={add}
        // Not `disabled:`, or every button would flash grey while the cart loads.
        className={`rounded-md px-5 py-2 font-medium ${
          unavailable
            ? "cursor-not-allowed bg-thread text-muted"
            : "cursor-pointer bg-cloth text-white hover:bg-ink"
        }`}
      >
        Add
      </button>
      {/* The height is reserved, so the list does not move under the finger. */}
      <p className="min-h-5 text-sm font-medium tabular-nums">
        {line && `${line.quantity} in cart`}
      </p>
      {reason && <p className="text-sm text-muted">{reason}</p>}
    </>
  );
}
