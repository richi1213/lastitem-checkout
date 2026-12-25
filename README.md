# lastitem-checkout

A small full-stack shop: browse products, manage a cart, place an order. Built with Next.js, TypeScript, Drizzle and Postgres.

The name points to the hardest problem it has to solve: two people want the last item, and only one can buy it.

> Status: the catalog and the cart work, and the server accepts orders. The Place order button and the confirmation page are not built yet.

## Run it

You need Docker.

```bash
docker compose up --build
```

Then open http://localhost:3000. If port 3000 is taken, set `APP_PORT`, for example `APP_PORT=3200`. Before the app starts, migrations run and 8 sample products are added. A restart keeps the stock as it is.

`GET /health` returns 200 when the app can reach the database and 503 when it cannot.

## Develop

You need Node.js 24, pnpm (`corepack enable`) and Docker.

```bash
pnpm install
cp .env.example .env
docker compose up -d --wait db
pnpm db:migrate
pnpm db:seed
pnpm dev
```

## Test

| Command                          | What it covers                            |
| -------------------------------- | ----------------------------------------- |
| `pnpm lint` and `pnpm typecheck` | Static checks                             |
| `pnpm test:unit`                 | Plain logic, no database                  |
| `pnpm test:integration`          | Code that talks to a real Postgres        |
| `pnpm build && pnpm test:e2e`    | Browser path against the production build |

Integration and browser tests need Postgres running. They use a separate `shop_test` database, which is created for you. Before the first browser run, install Chromium with `pnpm exec playwright install chromium`.

## How it was built

_To do: workflow graph. Working log: [docs/ai-log.md](docs/ai-log.md), review findings: [docs/reviews.md](docs/reviews.md)._

## Decisions

_To do: summary. Records: [docs/decisions/](docs/decisions/)._

## Usage and cost

_To do: summary table from [docs/ai-log.md](docs/ai-log.md)._

## Measurements

_To do: bundle size and Lighthouse results from the production build._

## Known limits

- Adding to the cart needs `localhost` or HTTPS. Over plain HTTP on another host, browsers do not offer `crypto.randomUUID`, which creates the order key.
- If Postgres drops a connection at the moment an order's transaction starts, Drizzle never returns that connection to the pool. After ten such failures the app cannot reach the database, `/health` returns 503, and the app must be restarted.
