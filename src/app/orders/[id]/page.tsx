import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { CatalogLink } from "@/app/catalog-link";
import { LoadErrorBoundary } from "@/app/load-error";
import { getDb } from "@/db/client";
import { getOrder } from "@/db/orders";
import { formatPrice } from "@/money";
import { formatOrderTime } from "@/order-time";

export const metadata: Metadata = {
  title: "Order",
  robots: { index: false },
};

export default function OrderPage({ params }: PageProps<"/orders/[id]">) {
  return (
    <LoadErrorBoundary
      heading={<Heading>Order</Heading>}
      message="We could not load the order."
    >
      <Suspense fallback={<OrderPlaceholder />}>
        <OrderDetails params={params} />
      </Suspense>
    </LoadErrorBoundary>
  );
}

// Says "confirmed" only once the order is known to exist (CONF-5).
function Heading({ children }: { children: React.ReactNode }) {
  return <h1 className="text-4xl font-semibold tracking-tight">{children}</h1>;
}

async function OrderDetails({
  params,
}: Pick<PageProps<"/orders/[id]">, "params">) {
  const id = z.uuidv4().safeParse((await params).id);
  const order = id.success ? await getOrder(getDb(), id.data) : null;
  if (!order) notFound();

  return (
    <>
      <Heading>Order confirmed</Heading>
      <dl className="mt-4 grid gap-x-6 gap-y-1 sm:grid-cols-[auto_1fr]">
        <dt className="text-muted">Status</dt>
        <dd className="font-medium first-letter:uppercase">{order.status}</dd>
        <dt className="text-muted">Order ID</dt>
        <dd className="font-medium break-all">{order.id}</dd>
        <dt className="text-muted">Placed</dt>
        <dd className="font-medium">
          <time dateTime={order.createdAt.toISOString()}>
            {formatOrderTime(order.createdAt)}
          </time>
        </dd>
      </dl>
      <ul aria-label="Order items" className="mt-4 divide-y divide-thread">
        {order.items.map((item) => (
          <li key={item.productId} className="flex justify-between gap-6 py-5">
            <div>
              <h2 className="text-xl font-semibold">{item.name}</h2>
              <p className="mt-1 text-muted tabular-nums">
                {item.quantity} × {formatPrice(item.unitPrice)}
              </p>
            </div>
            <p className="text-xl font-medium tabular-nums">
              {formatPrice(item.subtotal)}
            </p>
          </li>
        ))}
      </ul>
      <section aria-label="Summary" className="border-t-2 border-cloth pt-5">
        <p className="flex justify-between gap-6 text-2xl font-semibold">
          <span>Total</span>
          <span className="tabular-nums">{formatPrice(order.total)}</span>
        </p>
      </section>
      <CatalogLink />
    </>
  );
}

function OrderPlaceholder() {
  return (
    <>
      <Heading>Order</Heading>
      <div
        role="status"
        aria-label="Loading order"
        className="mt-4 motion-safe:animate-pulse"
      >
        <div className="h-20 w-80 max-w-full rounded bg-thread" />
        <div className="mt-4 flex justify-between gap-6 py-5">
          <div>
            <div className="h-7 w-36 rounded bg-thread" />
            <div className="mt-2 h-5 w-24 rounded bg-thread" />
          </div>
          <div className="h-7 w-20 rounded bg-thread" />
        </div>
      </div>
    </>
  );
}
