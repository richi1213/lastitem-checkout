import { connection } from "next/server";
import { getDb } from "@/db/client";
import { isDatabaseReachable } from "@/db/health";

export async function GET() {
  // Keeps the check out of the build-time prerender.
  await connection();

  const healthy = await isDatabaseReachable(getDb());
  return Response.json(
    { status: healthy ? "ok" : "unavailable" },
    { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
