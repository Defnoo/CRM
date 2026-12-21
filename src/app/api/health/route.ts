import { connection } from "next/server";
import { checkHealth } from "@/server/system/health";

export async function GET() {
  // Altijd per request uitvoeren, nooit prerenderen.
  await connection();
  const health = await checkHealth();
  return Response.json(health, {
    status: health.status === "ok" ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
