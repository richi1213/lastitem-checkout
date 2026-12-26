@AGENTS.md

# lastitem-checkout

Catalog, cart and order confirmation on Next.js, Drizzle and Postgres. SPEC.md defines behavior; docs/decisions/ explains the technical choices.

## Commands

- `docker compose up -d --wait db`: start Postgres
- `pnpm dev`
- `pnpm lint`, `pnpm format`, `pnpm typecheck`
- `pnpm test:unit`, `pnpm test:integration` (needs Postgres), `pnpm test` for both
- `pnpm build && pnpm test:e2e`: Playwright runs against the production build
- `node scripts/stress.mjs`: orders over HTTP against a separate Compose project, setup at the top of the script
- `pnpm db:generate` after changing src/db/schema.ts, then `pnpm db:migrate`

## Conventions

- Domain logic lives in plain modules. Routes, pages and actions stay thin.
- Server Components by default. Client code only for the cart and the Retry button.
- Validate input with Zod at every server boundary.
- Money is an integer number of tetri. Never use floats.
- An order request holds product IDs, quantities, the idempotency key and the total the buyer saw. The server reads prices itself and only compares that total, never stores or calculates with it.
- Never cache stock: no `"use cache"` on anything that reads it.
- Load order lines in one query, not one query per item.
- A new dependency needs a one-line reason in the commit message.
- Never edit a committed migration. Generate a new one.

## Workflow

- One slice per session: test-writer writes failing tests, the main session runs them and confirms the failure, then writes the code.
- Before calling reviewer: `mkdir -p .review && git add -N . && git diff <last-slice-commit> > .review/diff.patch`.
- Run subagents one at a time.
- The developer decides on every review finding and records it in docs/reviews.md.
- Never write estimated or invented numbers in docs/ai-log.md.

## Gotchas

- `cacheComponents` is on: uncached reads in a page need a `<Suspense>` boundary, and `export const dynamic` is not supported.
- A GET route handler that must run per request needs `await connection()`.
- With `cacheComponents`, earlier pages stay hidden in the DOM after client navigation. Use role-based or visible locators in Playwright.
- `output: "standalone"` is on, so use `pnpm start`, not `next start`.
- Integration and Playwright tests share the database in `TEST_DATABASE_URL`. Never run both at once.
- The test-writer path limit is a hook. It only runs after you accept the workspace trust dialog.
