# lastitem-checkout

A small full-stack shop: browse products, manage a cart, place an order. Built with Next.js, TypeScript, Drizzle and Postgres.

The name points to the hardest problem it has to solve: two people want the last item, and only one can buy it.

**Start here:** [decision 0002](docs/decisions/0002-checkout-transaction.md) shows how checkout sells the last item only once, and [docs/ai-log.md](docs/ai-log.md) shows what the AI got wrong and what I decided.

> Status: complete. All six slices of [docs/plan.md](docs/plan.md) are built. [SPEC.md](SPEC.md) defines every rule, with IDs that the plan and the decision records cite.

## Run it

You need Docker.

```bash
docker compose up --build
```

Then open http://localhost:3000. Before the app starts, migrations run and 8 sample products are added.

- Ports 3000 and 5432 must be free. To use others, set the environment variables `APP_PORT` and `DB_PORT`, for example to `3200` and `5433`.
- Orders lower the stock, and a restart keeps it that way. `docker compose down --volumes` deletes the database, so the next start has fresh stock.

`GET /health` returns 200 when the app can reach the database and 503 when it cannot.

## Develop

You need Node.js 24, pnpm (`corepack enable`) and Docker. If the app from the previous step is still running, stop it with `docker compose stop`.

```bash
pnpm install
cp .env.example .env
docker compose up -d --wait db
pnpm db:migrate
pnpm db:seed
pnpm dev
```

If port 5432 is taken, change `DB_PORT` and the port in both database URLs in `.env` before you start the database.

`pnpm dev` prints its address. It takes the next free port when 3000 is in use.

## Test

| Command                          | What it covers                                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `pnpm lint` and `pnpm typecheck` | Static checks                                                                                                |
| `pnpm test:unit`                 | Plain logic, no database                                                                                     |
| `pnpm test:integration`          | Code that talks to a real Postgres                                                                           |
| `pnpm build && pnpm test:e2e`    | Browser path against the production build                                                                    |
| `node scripts/stress.mjs`        | Many orders at once over HTTP against the container. Setup is at the top of [the script](scripts/stress.mjs) |

Integration and browser tests need Postgres running. They share a separate `shop_test` database, which is created for you, so never run both at the same time. Before the first browser run, install Chromium with `pnpm exec playwright install chromium`.

## How it was built

With Claude Code, in six slices. Each one went through the same steps:

```mermaid
flowchart LR
  spec["SPEC.md<br>rules with IDs"] --> tests["test-writer agent<br>failing tests"]
  tests --> code["main session<br>checks the failure, writes code"]
  code --> checks{"checks<br>green?"}
  checks -- no --> code
  checks -- yes --> review["reviewer agent<br>fresh context, read-only"]
  review --> verdict["developer<br>accepts, rejects, defers"]
  verdict -- accepted --> fix["main session<br>fixes, checks again"]
  verdict -- nothing to fix --> commit
  fix --> commit
```

- The test writer works from the spec, before the code exists. A hook stops it from editing anything outside `tests/`.
- Other hooks format every changed file and check types each time Claude stops. The setup is in [.claude/](.claude/) and [CLAUDE.md](CLAUDE.md).
- The six reviews produced 26 findings: 23 accepted, 1 rejected, 2 deferred. Each one, with the reason, is in [docs/reviews.md](docs/reviews.md).
- Slice 5 (measurements and this README) has no new rules, so it started without tests. Its review covers the whole project, and the bug it found got a failing test before the fix.

## Decisions

| Record                                                    | Choice                                                                                                  |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| [0001](docs/decisions/0001-one-next-app-with-postgres.md) | One Next.js app with Postgres, no separate API service                                                  |
| [0002](docs/decisions/0002-checkout-transaction.md)       | Checkout is one transaction: claim the order key, lock the products in ID order, check, lower the stock |
| [0003](docs/decisions/0003-data-model.md)                 | Order lines keep the name and price of the moment. The total is calculated, not stored                  |
| [0004](docs/decisions/0004-cart-in-the-browser.md)        | The browser stores product IDs and quantities. Names, prices and stock come from the server             |
| [0005](docs/decisions/0005-order-endpoint.md)             | Orders go through `POST /api/orders`, not a Server Action, so each result has a status code             |
| [0006](docs/decisions/0006-seed-after-migrations.md)      | Sample products are added by a seed step, not by a migration                                            |

0002 compares the design with the alternatives under load, and shows which tests fail when the protections are removed.

## Usage and cost

Measured values from [docs/ai-log.md](docs/ai-log.md), which also has input and cache tokens, and what the AI got wrong in each phase. The project setup was not measured.

**Calculated cost: $23.35-$28.78**, setup excluded. This is not a bill: it is the logged tokens of both models at Anthropic's list prices. The log does not separate 5-minute from 1-hour cache writes, which have different prices, so the range runs from all 5-minute to all 1-hour.

| Phase     | Elapsed     | Output tokens, main session and reviewer (Opus 5.6) | Output tokens, test-writer (Sonnet 5.6) |
| --------- | ----------- | --------------------------------------------------- | --------------------------------------- |
| Spec      | 19 min      | 22,328                                              |                                         |
| Plan      | 7 min       | 20,546                                              |                                         |
| Slice 1   | 13 min      | 38,400                                              | 16,734                                  |
| Slice 2   | 21 min      | 62,623                                              | 35,710                                  |
| Slice 3   | 15 min      | 40,030                                              | 22,080                                  |
| Slice 4   | 30 min      | 70,368                                              | 39,651                                  |
| Slice 5   | 31 min      | 74,242                                              | 2,163                                   |
| Slice 6   | 19 min      | 39,156                                              | 31,664                                  |
| **Total** | **155 min** | **367,693**                                         | **148,002**                             |

## Measurements

Taken on 26 December 2026 on a laptop (Intel Core i7-12650H, 16 GB, Windows 11), against the production build in the Compose container on the same machine. The cart and the order had 3 products.

**Download per page.** First visit in Chromium 161 with an empty cache, including what Next.js loads ahead for the linked pages. Compressed kB, the same in 3 runs.

| Page         | JavaScript | Fonts | CSS | HTML and data | Total |
| ------------ | ---------- | ----- | --- | ------------- | ----- |
| Catalog      | 172.1      | 60.1  | 4.7 | 10.5          | 247.4 |
| Cart         | 172.1      | 60.1  | 4.7 | 7.0           | 243.9 |
| Confirmation | 175.7      | 60.1  | 4.7 | 12.9          | 253.4 |

**Lighthouse 13.9.1.** Default settings: mobile, simulated slow 4G and a CPU slowed down 4 times. Median of 5 runs.

| Page         | Performance | Accessibility | Best practices | SEO | Largest paint | Blocking time | Layout shift |
| ------------ | ----------- | ------------- | -------------- | --- | ------------- | ------------- | ------------ |
| Catalog      | 100         | 100           | 100            | 100 | 0.76 s        | 12 ms         | 0            |
| Cart         | 97          | 100           | 100            | 100 | 2.57 s        | 18 ms         | 0            |
| Confirmation | 100         | 100           | 100            | 60  | 0.76 s        | 14 ms         | 0            |

The cart paints late because it exists only in the browser: JavaScript has to load before prices can be requested. SEO is 60 on the confirmation page because search engines are told not to index orders (CONF-4).

**Orders under load.** `node scripts/stress.mjs`, 3 rounds each, all requests sent at once. After every round the script compares the database with what was sent and answered: every order ID, its products, quantities and prices, and the stock that is left. They matched every time.

| Case                                                     | Answers                                                                                                                   |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 50 buyers, stock 10                                      | 10 created, 40 `items_unavailable`                                                                                        |
| The same order 50 times, stock 1                         | 1 created, 49 answered with that order                                                                                    |
| 200 orders of the same 5 products, half in reverse order | 200 created                                                                                                               |
| 3,000 orders of the same 5 products, far above the limit | 778 to 978 created, the rest `internal_error` after waiting 3 seconds for a connection. Sent again, every one was created |

## Known limits

- Adding to the cart needs `localhost` or HTTPS. Over plain HTTP on another host, browsers do not offer `crypto.randomUUID`, which creates the order key.
- If Postgres drops a connection at the moment an order's transaction starts, Drizzle never returns that connection to the pool. After ten such failures the app cannot reach the database, `/health` returns 503, and the app must be restarted.
- If a tab is closed while its order is being placed, and an order from another tab with the same cart is then rejected, the cart can forget that the first order is unconfirmed. Place order still leads to that order, unless it took the last item: then the button is disabled.
- If two tabs order the same cart with different quantities, and the answer to the first order arrives last, the cart keeps the units that were already ordered. The second tab shows a link to that order.
- There are 10 database connections, and a request waits at most 3 seconds for one. Far above that load, orders fail with `internal_error` and `/health` can briefly return 503. Trying again is safe, because the order key prevents a second order.
