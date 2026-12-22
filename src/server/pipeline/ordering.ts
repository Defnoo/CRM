import "server-only";
import { randomInt } from "node:crypto";
import { generateKeyBetween } from "fractional-indexing";
import type { TenantDb } from "@/server/db/tenant-client";

const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/**
 * Een plek tussen twee posities (`null` = begin of eind). Met een willekeurig staartje, zodat twee mensen die
 * tegelijk iets op dezelfde plek zetten niet dezelfde positie krijgen: daar past later niets meer tussen.
 */
export function positionBetween(above: string | null, below: string | null): string {
  const key = generateKeyBetween(above, below);
  // Een positie mag niet op 0 eindigen (regel van fractional-indexing).
  const unique = key + DIGITS[randomInt(62)] + DIGITS[randomInt(62)] + DIGITS[randomInt(1, 62)];
  return below !== null && unique >= below ? key : unique;
}

export type Placement = {
  /** De lead die er direct boven komt te staan. */
  afterId?: string | null;
  /** Alleen gebruikt als `afterId` ontbreekt of niet meer in deze fase staat. */
  beforeId?: string | null;
};

/**
 * Positie binnen een kolom, standaard bovenaan. De buren komen uit de database en niet van het scherm: door
 * filters en "Meer laden" ziet de gebruiker niet altijd alle kaarten.
 */
export async function findPosition(
  tx: TenantDb,
  stageId: string,
  { afterId, beforeId }: Placement = {},
  leadId?: string,
): Promise<string> {
  const others = { stageId, ...(leadId ? { id: { not: leadId } } : {}) };
  const select = { position: true } as const;
  const positionOf = async (id: string | null | undefined) =>
    id && id !== leadId ? (await tx.lead.findFirst({ where: { id, stageId }, select }))?.position : undefined;

  const above = await positionOf(afterId);
  if (above) {
    const next = await tx.lead.findFirst({
      where: { ...others, position: { gt: above } },
      orderBy: { position: "asc" },
      select,
    });
    return positionBetween(above, next?.position ?? null);
  }
  const below = await positionOf(beforeId);
  const previous = below
    ? await tx.lead.findFirst({
        where: { ...others, position: { lt: below } },
        orderBy: { position: "desc" },
        select,
      })
    : null;
  if (below) return positionBetween(previous?.position ?? null, below);
  const first = await tx.lead.findFirst({ where: others, orderBy: { position: "asc" }, select });
  return positionBetween(null, first?.position ?? null);
}
