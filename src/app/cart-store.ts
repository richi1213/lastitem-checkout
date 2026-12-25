import { useLayoutEffect, useReducer, useSyncExternalStore } from "react";
import { emptyCart, parseCart, type Cart } from "@/cart";

const STORAGE_KEY = "cart";

const listeners = new Set<() => void>();
let cart = emptyCart;
// The text that `cart` was read from. React needs the same object back for as
// long as the stored text is the same.
let cartText: string | null = null;
// After the first failure the cart lives in memory, until the page is reloaded.
let storageBlocked = false;

function readCart(): Cart {
  if (storageBlocked) return cart;
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (text !== cartText) {
      cart = parseCart(text);
      cartText = text;
    }
  } catch {
    storageBlocked = true;
  }
  return cart;
}

// Reads the stored cart first, so a change made in another tab is not lost.
export function updateCart(change: (cart: Cart) => Cart): Cart {
  cart = change(readCart());
  if (!storageBlocked) {
    try {
      const text = JSON.stringify(cart);
      localStorage.setItem(STORAGE_KEY, text);
      cartText = text;
    } catch {
      storageBlocked = true;
    }
  }
  listeners.forEach((listener) => listener());
  return cart;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Fires only for changes made in other tabs.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

// Null on the server and while hydrating, when the cart is not known yet.
export function useCart(): Cart | null {
  // A page hidden by Next.js misses cart changes. Layout effects run again when
  // it is shown, so this renders the current cart before the old one is painted.
  const [, refresh] = useReducer((count: number) => count + 1, 0);
  useLayoutEffect(() => refresh(), []);

  return useSyncExternalStore<Cart | null>(subscribe, readCart, () => null);
}
