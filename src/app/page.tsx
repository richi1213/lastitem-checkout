import { connection } from "next/server";
import { Suspense } from "react";
import { getDb } from "@/db/client";
import { listProducts } from "@/db/products";
import { formatPrice } from "@/money";
import { stockText } from "@/stock";
import { AddButton } from "./add-button";
import { LoadErrorBoundary } from "./load-error";

export default function CatalogPage() {
  return (
    <>
      <h1 className="text-4xl font-semibold tracking-tight">Catalog</h1>
      <LoadErrorBoundary message="We could not load the products.">
        <Suspense fallback={<ProductListPlaceholder />}>
          <ProductList />
        </Suspense>
      </LoadErrorBoundary>
    </>
  );
}

async function ProductList() {
  // Keeps the query out of the build, and stock out of the static page.
  await connection();
  const products = await listProducts(getDb());

  if (products.length === 0) {
    return <p className="mt-8 text-lg">No products yet</p>;
  }

  return (
    <ul aria-label="Products" className="mt-4 divide-y divide-thread">
      {products.map((product) => (
        <li key={product.id} className="flex justify-between gap-6 py-5">
          <div>
            <h2 className="text-xl font-semibold">{product.name}</h2>
            <p className="mt-1 text-muted">{product.description}</p>
            <StockText stock={product.stock} />
          </div>
          <div className="flex shrink-0 flex-col items-end gap-2">
            <p className="text-xl font-medium tabular-nums">
              {formatPrice(product.price)}
            </p>
            <AddButton
              productId={product.id}
              name={product.name}
              stock={product.stock}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function StockText({ stock }: { stock: number }) {
  const text = stockText(stock);
  if (!text) return null;
  return (
    <p
      className={`mt-1 font-medium ${stock === 0 ? "text-muted" : "text-madder"}`}
    >
      {text}
    </p>
  );
}

function ProductListPlaceholder() {
  return (
    <div
      role="status"
      aria-label="Loading products"
      className="mt-4 divide-y divide-thread motion-safe:animate-pulse"
    >
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className="flex justify-between gap-6 py-5">
          <div>
            <div className="h-7 w-36 rounded bg-thread" />
            <div className="mt-2 h-5 w-56 rounded bg-thread" />
          </div>
          <div className="flex flex-col items-end gap-2">
            <div className="h-7 w-16 rounded bg-thread" />
            <div className="h-10 w-16 rounded bg-thread" />
            {/* The line for "N in cart", so the list does not grow on loading. */}
            <div className="h-5" />
          </div>
        </div>
      ))}
    </div>
  );
}
