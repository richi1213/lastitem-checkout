import Link from "next/link";
import { hasSameLines, type Cart, type PricedLine } from "@/cart";
import { formatPrice } from "@/money";
import type { FailedOrder } from "./use-place-order";

const NOT_PLACED = "We could not place your order. Try again.";

// Why the last attempt to order this cart did not go through.
export function OrderMessages({
  cart,
  lines,
  total,
  failed,
}: {
  cart: Cart;
  lines: PricedLine[];
  total: number;
  failed: FailedOrder | null;
}) {
  const error = failed?.error?.error;

  if (cart.orderUnconfirmed) {
    return (
      <Message>
        {error === "internal_error"
          ? NOT_PLACED
          : "We could not confirm your order. Trying again will not create a second order."}
      </Message>
    );
  }
  // Another key means that a new cart has begun, here or in another tab.
  if (!failed || failed.cart.idempotencyKey !== cart.idempotencyKey) {
    return null;
  }
  if (error === "invalid_request") {
    return (
      <Message>
        Something is wrong with this cart. Reload the page and try again.
      </Message>
    );
  }

  // Once the buyer changes the cart, the two totals are no longer comparable.
  const untouched = hasSameLines(failed.cart.lines, cart.lines);
  const { seenTotal } = failed;
  const totalChanged = untouched && seenTotal !== null && seenTotal !== total;
  const flagged = lines.some((line) => line.problem !== null);
  return (
    <>
      {failed.error?.error === "key_already_used" && (
        <Message>
          You already placed an order from this cart.{" "}
          <Link
            href={`/orders/${failed.error.orderId}`}
            className="text-cloth underline underline-offset-4 hover:text-ink"
          >
            View that order
          </Link>
        </Message>
      )}
      {totalChanged && (
        <Message>
          Prices have changed. Your total was {formatPrice(seenTotal)} and is
          now {formatPrice(total)}.
        </Message>
      )}
      {/* Nothing else shows when the stock or price went back before the reload,
          or when the cart was changed before the buyer saw the answer. A changed
          price is always reported, or the next press would order at it unnoticed. */}
      {(error === "price_changed" ||
        (error === "items_unavailable" && untouched)) &&
        !totalChanged &&
        !flagged && <Message>{NOT_PLACED}</Message>}
    </>
  );
}

function Message({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="mt-4 font-medium text-madder">
      {children}
    </p>
  );
}
