# Build plan

Six slices, in order. The sixth was added after the first five were done. Each leaves the app working and the checks green. Rules are defined in [SPEC.md](../SPEC.md), technical choices in [decisions/](decisions/).

**Every slice:** failing tests from the spec, check that they fail for the right reason, code, all checks green, review by a fresh session, my verdict on each finding in [reviews.md](reviews.md), commit.

**Where rules are tested:** plain logic in unit tests, anything with SQL in integration tests, screens in Playwright. There is no component test setup, so screen rules are checked in a real browser.

## 1. Catalog

**Rules:** CAT-1, CAT-2, CAT-3, MON-2, SEED-1, SEED-2, catalog screen states.

**Build:** `products` table and migration, seed command, Compose and README changes, price formatting, header with links, catalog page with loading, empty and error states. Replaces the starter page and its images.

**Watch for:**

- The page must wait for a request (`await connection()`) before it queries. Otherwise `next build` runs the query, and there is no database at build time.
- The `₾` sign may be missing from the font. Check it in the browser.

**Done when:** `docker compose up --build` on a clean clone shows 8 products, and changing stock in the database shows after a reload.

## 2. Cart

**Rules:** CAT-4, CAT-5, MON-1, CART-1 to CART-7, CART-9 to CART-11, KEY-1, cart screen states.

**Build:** cart module, browser store, `GET /api/products`, Add button, unit count in the header, cart page. CART-10 comes last, because it is the first thing to cut.

**Watch for:** the server renders without a cart, so the count and the cart page must start in a loading state, not at zero.

**Done when:** a cart survives a reload, and short, sold-out and missing products are flagged.

## 3. Checkout on the server

**Rules:** ORD-1 to ORD-12, KEY-3 to KEY-6, and the status and body columns of Order responses.

**Build:** `orders` and `order_items` tables and migration, the checkout transaction, `POST /api/orders`, log lines.

**Tests that matter most:**

- 50 buyers for a stock of 10 (ORD-8).
- The same request twice at once for the last item: one order, both answers carry its ID (KEY-3, KEY-5).
- Many orders for the same products in opposite line order (ORD-9).
- A request with its own prices is rejected, and a wrong total never becomes the order's price (ORD-1, ORD-3).

**Done when:** these pass repeatedly, and the ORD-8 test fails after the lock and the stock guard are replaced by a plain read and write. The result of that experiment is recorded, the change is not committed.

## 4. Order flow in the browser

**Rules:** CART-8, KEY-2, KEY-7, RES-1, RES-2, CONF-1 to CONF-4, the buyer column of Order responses, place order and confirmation screen states.

**Build:** Place order button, a message for each failure, confirmation page, not-found page.

**Playwright:** the main path (browse, add, change quantity, order, confirmation), then a price change, short stock, a reused key, and a lost response for the last item followed by a reload (KEY-7).

**Done when:** the main path passes against the production build, and every row of Order responses has been seen on screen.

## 5. Proof and handover

**Rules:** none new.

**Build:** stress run over HTTP against the running container, bundle size and Lighthouse figures from the production build, README sections (workflow, decisions, measurements, known limits), final review of the whole project.

**Done when:** a clone in an empty folder works by following only the README.

## 6. Feedback

**Rules:** CAT-6, CONF-5, FB-1 to FB-4.

**Build:** `N in cart` at the Add button, a toast for add and remove, the `Order confirmed` heading with a catalog link, tab titles. No new dependency.

**Watch for:** an unknown order must never show `Order confirmed`, not even while it loads.

**Done when:** adding the last product on a phone shows a result without scrolling, and the page measurements in the README are taken again.
