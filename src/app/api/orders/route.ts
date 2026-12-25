import { getDb } from "@/db/client";
import { placeOrder } from "@/db/orders";
import { orderRequestSchema } from "@/order-request";

export async function POST(request: Request) {
  // A body that is not JSON becomes null, which the schema rejects.
  const body = await request.json().catch(() => null);
  const order = orderRequestSchema.safeParse(body);
  if (!order.success) {
    return Response.json({ error: "invalid_request" }, { status: 400 });
  }

  try {
    const result = await placeOrder(getDb(), order.data);
    if ("error" in result) return Response.json(result, { status: 409 });

    const { created, orderId } = result;
    if (created) {
      console.log(
        JSON.stringify({ level: "info", event: "order.created", orderId }),
      );
    }
    return Response.json({ orderId }, { status: created ? 201 : 200 });
  } catch (error) {
    // Drizzle wraps the driver error, which holds the useful part.
    const cause = error instanceof Error ? (error.cause ?? error) : error;
    console.error(
      JSON.stringify({
        level: "error",
        event: "order.internal_error",
        message: String(cause),
      }),
    );
    return Response.json({ error: "internal_error" }, { status: 500 });
  }
}
