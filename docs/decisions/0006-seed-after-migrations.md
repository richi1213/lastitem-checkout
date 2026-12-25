# 0006: Seed products in a step after the migrations

Status: accepted

## Context

`docker compose up` on a clean clone must show products, and a restart must not reset stock (SEED-2). Today that command only runs migrations.

## Choice

A seed command inserts the 8 products with fixed IDs and `on conflict do nothing`. The Compose `migrate` job runs it after the migrations. Developers run it as `pnpm db:seed`. It is a TypeScript file that Node.js 24 runs directly.

The browser tests empty their own database and run the same seed, so each run starts with known stock.

## Alternative

Insert the products in a migration.

## Reason

A migration would run by itself, but it puts sample data into the schema history, where it can never be edited, and into the integration test database, where each test creates its own products.

Cost: one more command in the developer setup. The seed file must use only TypeScript that Node.js can strip, and cannot use the `@/` import alias.
