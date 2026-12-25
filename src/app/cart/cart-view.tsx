"use client";

import Link from "next/link";
import {
  changeQuantity,
  limitReason,
  priceCart,
  removeLine,
  type CartProduct,
  type PricedLine,
} from "@/cart";
import { formatPrice } from "@/money";
import { updateCart, useCart } from "../cart-store";
import { LoadError } from "../load-error";
import { useCartProducts } from "./use-cart-products";

export function CartView() {
  const cart = useCart();
  const loading = useCartProducts(cart?.lines ?? []);

  if (cart === null) return <CartPlaceholder />;
  if (cart.lines.length === 0) return <EmptyCart />;
  if (loading.status === "failed") {
    return (
      <LoadError
        message="We could not load the prices."
        onRetry={loading.retry}
      />
    );
  }
  if (loading.status === "loading") return <CartPlaceholder />;

  const { lines, total } = priceCart(cart.lines, loading.products);
  return (
    <>
      <ul aria-label="Cart items" className="mt-4 divide-y divide-thread">
        {lines.map((line) => (
          <li key={line.productId} className="py-5">
            {line.product ? (
              <ProductLine line={line} product={line.product} />
            ) : (
              <MissingLine line={line} />
            )}
          </li>
        ))}
      </ul>
      <section aria-label="Summary" className="border-t-2 border-cloth pt-5">
        <p className="flex justify-between gap-6 text-2xl font-semibold">
          <span>Total</span>
          <span className="tabular-nums">{formatPrice(total)}</span>
        </p>
      </section>
    </>
  );
}

function ProductLine({
  line,
  product,
}: {
  line: PricedLine;
  product: CartProduct;
}) {
  const { productId, quantity, problem } = line;
  const limit = limitReason(quantity, product.stock);

  return (
    <>
      <div className="flex justify-between gap-6">
        <div>
          <h2 className="text-xl font-semibold">{product.name}</h2>
          <p className="mt-1 text-muted tabular-nums">
            {formatPrice(product.price)} each
          </p>
        </div>
        <p className="text-xl font-medium tabular-nums">
          {formatPrice(product.price * quantity)}
        </p>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center">
          <StepButton
            label={`Decrease quantity of ${product.name}`}
            disabled={quantity <= 1}
            onClick={() =>
              updateCart((cart) => changeQuantity(cart, productId, -1))
            }
          >
            −
          </StepButton>
          <output
            aria-label={`Quantity of ${product.name}`}
            className="w-10 text-center text-lg font-medium tabular-nums"
          >
            {quantity}
          </output>
          <StepButton
            label={`Increase quantity of ${product.name}`}
            disabled={problem !== null || limit !== null}
            onClick={() =>
              updateCart((cart) => changeQuantity(cart, productId, 1))
            }
          >
            +
          </StepButton>
        </div>
        {/* A flagged line is over the limit too. The flag says enough. */}
        {problem ? (
          <p className="font-medium text-madder">{problem}</p>
        ) : (
          limit && <p className="text-sm text-muted">{limit}</p>
        )}
        <RemoveButton label={`Remove ${product.name}`} productId={productId} />
      </div>
    </>
  );
}

// The cart stores no names, so a deleted product cannot be named.
function MissingLine({ line }: { line: PricedLine }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <h2 className="text-xl font-semibold text-madder">{line.problem}</h2>
      <RemoveButton
        label="Remove unavailable product"
        productId={line.productId}
      />
    </div>
  );
}

function StepButton({
  label,
  ...props
}: { label: string } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-label={label}
      className="size-10 cursor-pointer rounded-md border border-cloth text-xl text-cloth hover:bg-cloth hover:text-white disabled:cursor-not-allowed disabled:border-thread disabled:bg-transparent disabled:text-muted"
      {...props}
    />
  );
}

function RemoveButton({
  label,
  productId,
}: {
  label: string;
  productId: number;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => updateCart((cart) => removeLine(cart, productId))}
      className="ml-auto cursor-pointer py-2 font-medium text-cloth underline underline-offset-4 hover:text-ink"
    >
      Remove
    </button>
  );
}

function EmptyCart() {
  return (
    <div className="mt-8 text-lg">
      <p>Your cart is empty</p>
      <Link
        href="/"
        className="mt-4 inline-block font-medium text-cloth underline underline-offset-4 hover:text-ink"
      >
        Browse the catalog
      </Link>
    </div>
  );
}

function CartPlaceholder() {
  return (
    <div
      role="status"
      aria-label="Loading cart"
      className="mt-4 divide-y divide-thread motion-safe:animate-pulse"
    >
      {Array.from({ length: 2 }, (_, index) => (
        <div key={index} className="py-5">
          <div className="flex justify-between gap-6">
            <div>
              <div className="h-7 w-36 rounded bg-thread" />
              <div className="mt-2 h-5 w-24 rounded bg-thread" />
            </div>
            <div className="h-7 w-20 rounded bg-thread" />
          </div>
          <div className="mt-3 h-10 w-32 rounded bg-thread" />
        </div>
      ))}
    </div>
  );
}
