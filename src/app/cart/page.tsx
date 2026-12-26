import type { Metadata } from "next";
import { CartView } from "./cart-view";

export const metadata: Metadata = { title: "Cart" };

export default function CartPage() {
  return (
    <>
      <h1 className="text-4xl font-semibold tracking-tight">Cart</h1>
      <CartView />
    </>
  );
}
