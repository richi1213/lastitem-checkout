# 0005: Orders are placed through a route handler

Status: accepted

## Context

The cart must send an order and tell seven different results apart (see Order responses in SPEC.md).

## Choice

`POST /api/orders` with a JSON body:

```json
{
  "idempotencyKey": "0b8f3f0e-3c1c-4f0e-9d57-0a2f6f1f7a11",
  "expectedTotal": 5997,
  "lines": [{ "productId": 1, "quantity": 3 }]
}
```

| Status   | Body                                                                              |
| -------- | --------------------------------------------------------------------------------- |
| 201, 200 | `{ "orderId": "…" }`                                                              |
| 400      | `{ "error": "invalid_request" }`                                                  |
| 409      | `{ "error": "key_already_used", "orderId": "…" }`                                 |
| 409      | `{ "error": "items_unavailable", "items": [{ "productId": 1, "available": 2 }] }` |
| 409      | `{ "error": "price_changed", "total": 6297 }`                                     |
| 500      | `{ "error": "internal_error" }`                                                   |

`available` is `null` for an unknown product. Unknown fields in the request are rejected, so a client that sends its own prices gets a 400 (ORD-1).

## Alternative

A Server Action, which is less wiring and typed from end to end.

## Reason

Status codes make each result explicit, and the endpoint can be tested and stressed over plain HTTP.

Cost: we write the `fetch` call and check the response with Zod ourselves.
