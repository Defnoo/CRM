import "server-only";
import { randomInt } from "node:crypto";
import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing";
import type { TenantDb } from "@/server/db/tenant-client";

const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/**
 * Een plek tussen twee posities (`null` = begin of eind). Met een willekeurig staartje, zodat twee mensen die
 * tegelijk iets op dezelfde plek zetten niet dezelfde positie krijgen: daar past later niets meer tussen.
 */
export function positionBetween(above: string | null, below: string | null): string {
  return withTail(generateKeyBetween(above, below), below);
}

function withTail(key: string, below: string | null): string {
  // Een positie mag niet op 0 eindigen (regel van fractional-indexing).
  const unique = key + DIGITS[randomInt(62)] + DIGITS[randomInt(62)] + DIGITS[randomInt(1, 62)];
  return below !== null && unique >= below ? key : unique;
}

/** Meerdere plekken tussen twee posities, van boven naar beneden. */
export function positionsBetween(above: string | null, below: string | null, count: number): string[] {
  const keys = generateNKeysBetween(above, below, count);
  return keys.map((key, index) => withTail(key, keys[index + 1] ?? below));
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

/**
 * Plekken voor nieuwe leads, bovenaan de kolom. De batches van één import komen onder elkaar, zodat de volgorde
 * van het bestand bewaard blijft.
 */
export async function findPositions(
  tx: TenantDb,
  stageId: string,
  count: number,
  importJobId?: string,
): Promise<string[]> {
  const select = { position: true } as const;
  const previous = importJobId
    ? await tx.lead.findFirst({ where: { stageId, importJobId }, orderBy: { position: "desc" }, select })
    : null;
  const next = await tx.lead.findFirst({
    where: { stageId, ...(previous ? { position: { gt: previous.position } } : {}) },
    orderBy: { position: "asc" },
    select,
  });
  return positionsBetween(previous?.position ?? null, next?.position ?? null, count);
}
