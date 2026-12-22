import { createLoader, parseAsStringLiteral } from "nuqs/server";
import { addDays, addMonths, startOfMonth, startOfWeek, type DateString } from "@/lib/dates";

/** De periodes van het dashboard. Dezelfde waarden staan in de url van de leadlijst, zodat een tegel doorklikt. */
export const PERIODS = ["week", "maand", "30-dagen"] as const;
export type Period = (typeof PERIODS)[number];

export const PERIOD_LABELS: Record<Period, string> = {
  week: "Deze week",
  maand: "Deze maand",
  "30-dagen": "Laatste 30 dagen",
};

export const loadPeriod = createLoader({ periode: parseAsStringLiteral(PERIODS).withDefault("maand") });

/** Kalenderdagen, begin en eind allebei inclusief. */
export type DayRange = { from: DateString; to: DateString };

/** Loopt altijd tot en met vandaag. */
export function periodRange(period: Period, today: DateString): DayRange {
  switch (period) {
    case "week":
      return { from: startOfWeek(today), to: today };
    case "maand":
      return { from: startOfMonth(today), to: today };
    case "30-dagen":
      return { from: addDays(today, -29), to: today };
  }
}

/**
 * Waarmee een periode wordt vergeleken: dezelfde dagen een week of maand eerder, of de 30 dagen ervoor. Zo staat
 * een halve week niet naast een hele. Is de vorige maand korter, dan stopt de vergelijking op de laatste dag daarvan.
 */
export function previousRange(period: Period, today: DateString): DayRange {
  const { from } = periodRange(period, today);
  switch (period) {
    case "week":
      return { from: addDays(from, -7), to: addDays(today, -7) };
    case "maand":
      return { from: addMonths(from, -1), to: addMonths(today, -1) };
    case "30-dagen":
      return { from: addDays(from, -30), to: addDays(today, -30) };
  }
}

/** Verschil in hele procenten, of `null` als er niets is om mee te vergelijken. */
export function percentChange(current: number, previous: number): number | null {
  return previous === 0 ? null : Math.round(((current - previous) / previous) * 100);
}
