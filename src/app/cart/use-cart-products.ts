import { useEffect, useLayoutEffect, useState } from "react";
import * as z from "zod/mini";
import { cartProductSchema, type CartLine, type CartProduct } from "@/cart";

const responseSchema = z.object({ products: z.array(cartProductSchema) });

type Loaded = { ids: string[]; attempt: number; products: CartProduct[] };

function covers(loaded: Loaded, ids: string) {
  return ids.split(",").every((id) => loaded.ids.includes(id));
}

async function fetchProducts(ids: string, signal: AbortSignal) {
  const response = await fetch(`/api/products?ids=${ids}`, { signal });
  if (!response.ok) throw new Error(`Products answered ${response.status}`);
  return responseSchema.parse(await response.json()).products;
}

// Current name, price and stock of the products in the cart.
export function useCartProducts(lines: CartLine[]) {
  const [loaded, setLoaded] = useState<Loaded | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Sorted, so only a different set of products is a new request.
  const ids = lines
    .map((line) => line.productId)
    .sort((a, b) => a - b)
    .join(",");

  useEffect(() => {
    if (ids === "") return;
    const controller = new AbortController();
    fetchProducts(ids, controller.signal).then(
      (products) => {
        // An answer to an outdated request must not replace a newer one.
        if (controller.signal.aborted) return;
        setLoaded({ ids: ids.split(","), attempt, products });
      },
      () => {
        if (controller.signal.aborted) return;
        // After a line is removed, the products on screen are still enough.
        // After reload() they are not: they are known to be outdated.
        setLoaded((current) =>
          current !== null &&
          current !== "failed" &&
          current.attempt === attempt &&
          covers(current, ids)
            ? current
            : "failed",
        );
      },
    );
    return () => controller.abort();
  }, [ids, attempt]);

  // Next.js hides this page instead of unmounting it. Forget the products then,
  // so that reopening the cart never shows old prices.
  useLayoutEffect(() => () => setLoaded(null), []);

  function retry() {
    setLoaded(null);
    setAttempt((count) => count + 1);
  }

  // Unlike retry, keeps the products on screen until the new ones arrive.
  function reload() {
    setAttempt((count) => count + 1);
  }

  if (loaded === "failed") return { status: "failed", retry } as const;
  // Removing a line keeps the rest on screen. A line that was never asked for,
  // added in another tab, has to load first.
  if (loaded === null || !covers(loaded, ids)) {
    return { status: "loading" } as const;
  }
  return {
    status: "ready",
    products: loaded.products,
    reloading: loaded.attempt !== attempt,
    reload,
  } as const;
}
