# 0002: Checkout claims the key, then locks, checks and updates

Status: accepted

## Context

Checkout must not oversell (ORD-8), must report every problem line (ORD-5), must not deadlock (ORD-9), and must return the first order when a request is repeated (KEY-3, KEY-5). The hard case combines them: a double click on the last item.

## Choice

One `READ COMMITTED` transaction:

1. Insert the order with its idempotency key, `on conflict do nothing`. A simultaneous request with the same key waits here until the first one ends.
2. If nothing was inserted, the key has an order. Load its lines and answer `200` or `key_already_used`.
3. Select all products of the order `for update`, sorted by ID.
4. Check every line. If any is short or unknown, roll back with the full list.
5. Compare the total. If it differs, roll back.
6. Lower the stock in one statement that still has `stock >= quantity`, and check that every line was updated. Insert the order items.

A rejection rolls back step 1 too, so the key stays free (KEY-6). The table also has `check (stock >= 0)`.

## Alternative

- **Look the key up first, insert the order last.** The usual order of steps, and wrong here.
- **Only the guarded update, line by line.** Less code, but it stops at the first short line.
- **`SERIALIZABLE` with retries.** Correct, but needs a retry loop and makes failures under load harder to explain.

## Reason

I compared the designs with a throwaway script on Postgres 17, three runs each, with a pool of 10 connections:

| Case                                                     | Key claimed first                | Alternative                                                                                             |
| -------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Last item, same request sent twice at once, 300 times    | 300 created, 300 repeats         | Lookup first: in 299 of 300 the second request was told `items_unavailable`, although the order existed |
| 400 orders of the same 5 products, half in reverse order | All 400 created in each run      | Unsorted updates: at most 4 created per run, the rest failed on deadlocks or waiting for a connection   |
| Stock 10, 50 buyers                                      | 10 created, 40 rejected, stock 0 | Not compared                                                                                            |

With lookup first, the second request finds no order, waits for the product lock, and then sees the stock its own first request took.

Cost: rows stay locked for the whole transaction, so orders for one popular product run one after another. Under extreme load a request can wait longer than the 3-second connection timeout and get `internal_error`. Retrying is safe because of the key.

## Check of the tests

After the code was written, I broke it on purpose and ran the integration tests for orders once per change. None of these changes were committed.

| Change                                                               | Result                                                                                                      |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Lock and guard replaced by a plain read and a write of the new stock | Stock 10, 50 buyers: all 50 orders created. The uneven stock test and the opposite line order test fail too |
| Lock removed, guard kept                                             | Nothing oversold in the ORD-8 test, but late buyers get `internal_error` instead of `items_unavailable`     |
| Products locked without sorting by ID                                | The opposite line order test fails with `internal_error`                                                    |
| Guard removed, lock kept                                             | All tests pass. The guard is a second barrier, and no test can reach it while the lock works                |
