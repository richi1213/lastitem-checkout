# Specification

A small shop: browse products, manage a cart, place an order. The hard part is correctness when several people want the last item.

This file defines behavior. Technical choices are in [docs/decisions/](docs/decisions/). Each rule has an ID so tests and reviews can cite it.

## Scope

| Screen       | Path           | Purpose                                                  |
| ------------ | -------------- | -------------------------------------------------------- |
| Catalog      | `/`            | List products, add to cart                               |
| Cart         | `/cart`        | Change quantities, remove items, see totals, place order |
| Confirmation | `/orders/{id}` | Show a placed order                                      |

A header on every screen links to the catalog and the cart, and shows the number of units in the cart.

**Non-goals:** login, payment, delivery, tax, buyer details, admin, search, pagination, product images, cancelling or changing an order, reserving stock for a cart, rate limiting.

**Terms**

- **Line:** one product and its quantity.
- **Line subtotal:** unit price × quantity.
- **Total:** the sum of the line subtotals. Nothing is added to it.
- **Tetri:** 1/100 of a lari. All amounts are whole numbers of tetri.

## Rules

### Catalog

- **CAT-1** Every product is listed by name, in alphabetical order, with description and price. Products with no stock are listed too.
- **CAT-2** Stock is read from the database on every request and never cached.
- **CAT-3** Stock text: `Out of stock` at 0, `Only N left` from 1 to 5, nothing above 5.
- **CAT-4** Add puts one unit in the cart.
- **CAT-5** Add is disabled when the product is out of stock, or when the cart already holds all of its stock or 10 units. In the last two cases the reason is shown: `Only N in stock` or `Maximum 10 per order`. If both apply, the stock message is shown.
- **CAT-6** A product that is in the cart shows `N in cart` at its Add button.

### Money

- **MON-1** Prices, subtotals and totals are calculated in whole tetri, without floating-point arithmetic.
- **MON-2** Amounts are shown as `₾19.99`: symbol first, two decimals, comma for thousands (`₾1,250.00`).

### Cart

- **CART-1** The browser stores only product IDs, quantities, the idempotency key and whether an order attempt is unconfirmed (KEY-7), in localStorage. Names, prices and stock always come from the server.
- **CART-2** A quantity is a whole number from 1 to 10. Buttons change it by one. At 1, minus is disabled, and Remove deletes the line.
- **CART-3** Plus is disabled at the stock limit or at 10 units, with the same messages as CAT-5.
- **CART-4** The cart shows unit price, quantity and subtotal for each line, and one total.
- **CART-5** Opening the cart loads current prices and stock. A price that changed since the last visit is shown without a notice.
- **CART-6** A line with more units than are in stock keeps its quantity and shows `Only N left` or `Out of stock`. It still counts toward the total.
- **CART-7** A line whose product no longer exists shows `No longer available` and can only be removed. It does not count toward the total.
- **CART-8** Place order is disabled while any line is flagged by CART-6 or CART-7, unless an order attempt is unconfirmed (KEY-7).
- **CART-9** If the stored cart is unreadable or any part of it is invalid, the whole cart is replaced by an empty one with a new key.
- **CART-10** A cart change in one browser tab appears in other open tabs.
- **CART-11** If the browser blocks localStorage, the cart still works, but only until the page is reloaded.

### Placing an order

- **ORD-1** The cart sends `POST /api/orders` with product IDs, quantities, the idempotency key and the total the buyer saw. Names and unit prices are not accepted as input.
- **ORD-2** A request has 1 to 50 lines, each product at most once, and quantities that follow CART-2. Anything else is rejected as `invalid_request`.
- **ORD-3** The server calculates the total from database prices. The total sent by the client is only compared with it, never stored or used in a calculation.
- **ORD-4** If the two totals differ, the order is rejected as `price_changed`, whether the price went up or down.
- **ORD-5** If any line asks for more than is in stock, or for an unknown product, the order is rejected as `items_unavailable`. The response lists every such line, not only the first.
- **ORD-6** An order succeeds completely or not at all. A rejected order leaves no order, no order items and no stock change.
- **ORD-7** A successful order lowers the stock of each product by the ordered quantity. Stock is never negative.
- **ORD-8** Concurrent orders never sell more than the stock. With stock 10 and 50 simultaneous orders of 1 unit: 10 succeed, 40 are rejected as `items_unavailable`, stock is 0, and 10 orders exist.
- **ORD-9** Concurrent orders for the same products in a different line order do not fail because of each other's locks.
- **ORD-10** The order stores each product's name and unit price as they were when it was placed. Later product changes do not alter it.
- **ORD-11** An order has the status `confirmed`. No other status exists, because there is no payment or fulfilment.
- **ORD-12** Each created order and each `internal_error` writes one structured log line. For a created order it includes the order ID.

### Idempotency

- **KEY-1** The key is a random UUID, created with the first item added to a cart.
- **KEY-2** The key survives reloads, quantity changes, emptying the cart, rejected orders and lost responses. It is replaced only after a successful order, after `key_already_used`, or by CART-9.
- **KEY-3** Same key, same products and quantities: no new order. The server returns the existing order, even if prices or stock have changed since. Line order does not matter.
- **KEY-4** Same key, different products or quantities: rejected as `key_already_used`, with the existing order's ID.
- **KEY-5** Simultaneous requests with the same key create at most one order.
- **KEY-6** A rejected order does not use up its key.
- **KEY-7** An order attempt is unconfirmed from the moment it is sent until the server answers with anything other than `internal_error`. Reopening the cart in this state shows the connection lost message and keeps Place order enabled, so a buyer whose own order took the last item can still reach it.

### Confirmation

- **CONF-1** The page shows order ID, status, time (Asia/Tbilisi for every visitor, labelled as Tbilisi time), the lines with name, unit price, quantity and subtotal, and the total.
- **CONF-2** The order ID is a random UUID (version 4). Anyone with the link can open the page. This is acceptable because an order holds no personal data.
- **CONF-3** Unknown and malformed IDs show the same not-found page. Its HTTP status may be 200, because the page is streamed.
- **CONF-4** Search engines are told not to index order pages.
- **CONF-5** The heading of a loaded order is `Order confirmed`, and a catalog link follows the total. While the order loads, and when loading fails, the heading is `Order`, because nothing is known about the order yet.

### Feedback

- **FB-1** Adding a unit shows a toast with `{name} added to cart`. Removing a line shows `{name} removed from cart`, or `Product removed from cart` for a product that no longer exists. A press that changes nothing shows no toast.
- **FB-2** A toast disappears after 4 seconds, and a new one replaces it at once, also for the same product. Only the tab where the button was pressed shows it. Screen readers announce it. It never takes focus. A tap on it closes it and does nothing else, so it can never reach Place order underneath. Beside it, clicks work as usual.
- **FB-3** Nothing else has a toast. A quantity change shows in the number, a placed order opens its confirmation, and a failed order needs a message that stays.
- **FB-4** Browser tab titles: `lastitem-checkout` for the catalog, `Cart | lastitem-checkout`, and `Order | lastitem-checkout`.

### Seed data

- **SEED-1** There are 8 products, including: one with stock 0, one with stock 1, one with stock 3, one with stock above 10, and one that costs 1999 tetri.
- **SEED-2** Seeding again adds missing products and never changes existing ones, so a restart does not reset stock.

## Order responses

Checks run in this order, and the first failure decides the response.

| Result                         | Status | Body                                                              | What the buyer sees                                                                                                       |
| ------------------------------ | ------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Invalid input                  | 400    | `invalid_request`                                                 | `Something is wrong with this cart. Reload the page and try again.`                                                       |
| Key used for the same cart     | 200    | order ID                                                          | Same as created                                                                                                           |
| Key used for a different cart  | 409    | `key_already_used`, order ID                                      | `You already placed an order from this cart`, with a link to it. The cart stays, and pressing Place order again orders it |
| Short stock or unknown product | 409    | `items_unavailable`, and per line: product ID, available quantity | Every affected line flagged as in CART-6 and CART-7                                                                       |
| Total differs                  | 409    | `price_changed`, current total                                    | `Prices have changed`, with the old and new total. The buyer can order again                                              |
| Created                        | 201    | order ID                                                          | Cart is emptied, confirmation page opens                                                                                  |
| Unexpected failure             | 500    | `internal_error`, no internal details                             | `We could not place your order. Try again.`                                                                               |
| No response (connection lost)  | none   | none                                                              | `We could not confirm your order. Trying again will not create a second order.`                                           |

- **RES-1** The cart keeps its contents after every failure.
- **RES-2** After any 409 the cart reloads prices and stock. If this changes the total the buyer saw, the `Prices have changed` message is shown, whatever the rejection reason was.
- **RES-3** A successful order takes only what was ordered out of the cart. Units added while it was being placed stay, under a new key.

## Screen states

| Screen       | Loading                                                            | Empty                              | Error                                                   | Success            |
| ------------ | ------------------------------------------------------------------ | ---------------------------------- | ------------------------------------------------------- | ------------------ |
| Catalog      | Placeholder list                                                   | `No products yet`                  | Message and Retry                                       | Product list       |
| Cart         | Placeholder lines. Never shows the empty state first               | `Your cart is empty`, catalog link | Message and Retry if prices cannot load, no Place order | Lines and total    |
| Place order  | Button disabled and reads `Placing order…`, cart cannot be changed | Not shown                          | See Order responses                                     | Confirmation opens |
| Confirmation | Placeholder order                                                  | Not found page with a catalog link | Message and Retry                                       | Order details      |

## If scope must shrink

Cut in this order: tab sync (CART-10), `Only N left` on the catalog (part of CAT-3), the message and link for `key_already_used` (it becomes a plain rejection).

Never cut: server-side prices, the stock transaction, idempotency, or their tests.

## Open questions

None.
