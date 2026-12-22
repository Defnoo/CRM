import "server-only";
import type { TenantDb } from "@/server/db/tenant-client";

const COLORS = ["#64748b", "#0ea5e9", "#6366f1", "#a855f7", "#ec4899", "#f59e0b", "#16a34a", "#14b8a6"];

const key = (name: string) => name.toLowerCase();

/** Zoekt tags op naam (hoofdletters maken niet uit) en maakt aan wat er nog niet is. */
export async function resolveTags(
  tx: TenantDb,
  organizationId: string,
  names: string[],
): Promise<{ id: string; name: string }[]> {
  const wanted = new Map(names.map((name) => [key(name), name]));
  if (wanted.size === 0) return [];

  const load = async () => {
    const all = await tx.tag.findMany({ select: { id: true, name: true } });
    return { all, matches: all.filter((tag) => wanted.has(key(tag.name))) };
  };
  const { all, matches } = await load();
  const known = new Set(matches.map((tag) => key(tag.name)));
  const missing = [...wanted].filter(([tagKey]) => !known.has(tagKey));
  if (missing.length === 0) return matches;

  await tx.tag.createMany({
    data: missing.map(([, name], index) => ({
      organizationId,
      name,
      color: COLORS[(all.length + index) % COLORS.length],
    })),
    skipDuplicates: true, // iemand anders kan dezelfde tag net hebben aangemaakt
  });
  return (await load()).matches;
}
