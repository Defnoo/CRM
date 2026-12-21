import "server-only";
import { basePrisma } from "@/server/db/client";

export type HealthStatus = {
  status: "ok" | "error";
  database: "ok" | "unreachable";
  databaseRole?: string;
};

/** Controleert of de database bereikbaar is en met welke rol de app verbindt (moet crm_app zijn). */
export async function checkHealth(): Promise<HealthStatus> {
  try {
    const rows = await basePrisma().$queryRaw<{ role: string }[]>`SELECT current_user AS role`;
    return { status: "ok", database: "ok", databaseRole: rows[0]?.role };
  } catch {
    return { status: "error", database: "unreachable" };
  }
}
