import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { addDays, startOfDay } from "@/lib/dates";
import type { DayRange } from "@/lib/periods";

/**
 * De vaste definities van de kengetallen (ARCHITECTURE.md §5.2 V6). Het dashboard telt ermee en de leadlijst filtert
 * ermee, zodat een tegel en de lijst erachter altijd hetzelfde aantal geven.
 */

/** Hele dagen in de tijdzone van de organisatie, als tijdstippen voor de database. */
const instants = ({ from, to }: DayRange, timezone: string) => ({
  gte: startOfDay(from, timezone),
  lt: startOfDay(addDays(to, 1), timezone),
});

/** Nieuwe leads: binnengekomen in de periode. */
export function receivedIn(range: DayRange, timezone: string) {
  return { receivedAt: instants(range, timezone) } satisfies Prisma.LeadWhereInput;
}

/**
 * Gewonnen: in de periode voor het eerst in een gewonnen-fase gekomen. Een import telt niet als winnen (§7.5), en
 * een lead die later is heropend blijft meetellen in de periode waarin hij gewonnen is.
 */
export function wonIn(range: DayRange, timezone: string) {
  const { gte, lt } = instants(range, timezone);
  const isWin = { toStage: { type: "WON" }, source: { not: "IMPORT" } } as const;
  return {
    stageEvents: { some: { ...isWin, changedAt: { gte, lt } }, none: { ...isWin, changedAt: { lt: gte } } },
  } satisfies Prisma.LeadWhereInput;
}
