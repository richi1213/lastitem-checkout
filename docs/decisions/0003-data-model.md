# 0003: Orders keep price snapshots, and the total is calculated

Status: accepted

## Context

An order must not change when a product does (ORD-10), its ID must not be guessable (CONF-2), and money must stay exact (MON-1).

## Choice

| Table         | Columns                                                                                                                        |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `products`    | `id` integer primary key, `name`, `description`, `price` integer > 0, `stock` integer >= 0                                     |
| `orders`      | `id` uuid v4 primary key, `idempotency_key` uuid unique, `status` (only `confirmed` allowed), `created_at` with time zone      |
| `order_items` | `order_id`, `product_id`, `product_name`, `unit_price` integer > 0, `quantity` 1 to 10. Primary key (`order_id`, `product_id`) |

- The order total is the sum of its lines and is not stored.
- Product IDs are set by the seed, not generated.
- The primary key of `order_items` starts with `order_id`, so loading the lines of an order needs no extra index.

## Alternative

Store `total` on the order. Use UUIDs for products too.

## Reason

- Order lines never change, so a stored total could only repeat the sum or contradict it. Leaving it out also lets checkout insert the order before prices are read, which 0002 depends on.
- Product IDs are public and carry no secret. Small integers are easy to read, and give the order in which rows are locked.
- The limits are in the database as well as in Zod, so a bug in the code cannot store an invalid row.

Cost: a list of many orders with totals would need a join and a sum. There is no such screen. If products were ever created outside the seed, their IDs would have to be generated.
