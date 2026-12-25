import { connection, type NextRequest } from "next/server";
import { z } from "zod";
import { MAX_LINES, productIdSchema } from "@/cart";
import { getDb } from "@/db/client";
import { listProductsByIds } from "@/db/products";

const idsSchema = z
  .string()
  .transform((ids) => ids.split(","))
  .pipe(
    z.array(z.coerce.number<string>().pipe(productIdSchema)).max(MAX_LINES),
  );

const headers = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest) {
  // Prices and stock must come from this request, never from the build.
  await connection();

  const ids = idsSchema.safeParse(request.nextUrl.searchParams.get("ids"));
  if (!ids.success) {
    return Response.json(
      { error: "invalid_request" },
      { status: 400, headers },
    );
  }

  const products = await listProductsByIds(getDb(), ids.data);
  return Response.json({ products }, { headers });
}
