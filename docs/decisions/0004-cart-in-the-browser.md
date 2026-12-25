# 0004: The cart lives in localStorage and asks the server for the rest

Status: accepted

## Context

There is no login. The cart must survive reloads, sync between tabs (CART-10), and never show stored prices or stock (CART-1).

## Choice

- A plain module holds the cart rules: add, change, remove, validate, calculate. It has no React and no browser API, so unit tests cover it.
- A small store connects it to localStorage and to React with `useSyncExternalStore`. The browser's `storage` event updates other tabs. If localStorage is blocked, the store keeps the cart in memory (CART-11). Beside the cart it saves the idempotency key and whether an order attempt is unconfirmed (KEY-7).
- `GET /api/products?ids=1,2` returns name, price and stock. Unknown IDs are left out, which is how the cart finds products that no longer exist (CART-7). The response is never cached.

## Alternative

- **A cart table and a cookie.** Would work across devices only with login, and adds writes, cleanup and a session.
- **Passing the whole catalog to the cart page.** No endpoint needed, but it sends every product to show two.
- **SWR or TanStack Query, and a state library.** Solve caching and sharing that one screen with one request does not need.

## Reason

It is the least code that meets the rules, and it adds no dependency.

Cost: we write the loading, error and outdated-response handling of that one request ourselves. The cart appears only after JavaScript has loaded, so the page needs a loading state.
