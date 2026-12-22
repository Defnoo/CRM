import { describe, expect, it } from "vitest";
import { addMonths, formatDayRange, startOfDay, startOfWeek } from "@/lib/dates";
import { hasLeadFilters, loadLeadFilters } from "@/lib/lead-filters";
import { percentChange, periodRange, previousRange, type Period } from "@/lib/periods";

const TZ = "Europe/Amsterdam";

describe("periodes", () => {
  it.each<[Period, string, string[], string[]]>([
    // woensdag
    ["week", "2026-12-16", ["2026-12-14", "2026-12-16"], ["2026-12-07", "2026-12-09"]],
    ["maand", "2026-12-16", ["2026-12-01", "2026-12-16"], ["2026-11-01", "2026-11-16"]],
    ["30-dagen", "2026-12-16", ["2026-11-17", "2026-12-16"], ["2026-10-18", "2026-11-16"]],
    // zondag hoort bij de week die op maandag begon
    ["week", "2026-12-20", ["2026-12-14", "2026-12-20"], ["2026-12-07", "2026-12-13"]],
    // week over de jaargrens
    ["week", "2027-01-01", ["2026-12-28", "2027-01-01"], ["2026-12-21", "2026-12-25"]],
    ["maand", "2027-01-01", ["2027-01-01", "2027-01-01"], ["2026-12-01", "2026-12-01"]],
    // de vorige maand is korter
    ["maand", "2027-03-31", ["2027-03-01", "2027-03-31"], ["2027-02-01", "2027-02-28"]],
  ])("%s op %s", (period, today, [from, to], [previousFrom, previousTo]) => {
    expect(periodRange(period, today)).toEqual({ from, to });
    expect(previousRange(period, today)).toEqual({ from: previousFrom, to: previousTo });
  });

  it.each([
    [12, 10, 20],
    [5, 10, -50],
    [10, 10, 0],
    [0, 4, -100],
    [2, 3, -33],
    [3, 0, null],
    [0, 0, null],
  ])("van %i naar vorige %i is %s procent", (current, previous, expected) =>
    expect(percentChange(current, previous)).toBe(expected),
  );
});

describe("datums voor periodes", () => {
  it.each([
    ["2026-01-31", 1, "2026-02-28"],
    ["2028-01-31", 1, "2028-02-29"],
    ["2026-12-15", 1, "2027-01-15"],
    ["2026-01-15", -1, "2025-12-15"],
    ["2026-03-30", -1, "2026-02-28"],
  ])("%s plus %i maanden", (date, months, expected) => expect(addMonths(date, months)).toBe(expected));

  it("de week begint op maandag", () => {
    expect(startOfWeek("2026-12-21")).toBe("2026-12-21");
    expect(startOfWeek("2026-12-27")).toBe("2026-12-21");
  });

  it("een dag begint om middernacht in de organisatie, ook rond de klokwissel", () => {
    expect(startOfDay("2026-12-22", TZ).toISOString()).toBe("2026-12-21T23:00:00.000Z");
    expect(startOfDay("2026-03-29", TZ).toISOString()).toBe("2026-03-28T23:00:00.000Z");
    expect(startOfDay("2026-03-30", TZ).toISOString()).toBe("2026-03-29T22:00:00.000Z");
  });

  it.each([
    ["2026-12-01", "2026-12-22", "1 t/m 22 dec"],
    ["2026-11-23", "2026-12-22", "23 nov t/m 22 dec"],
    ["2026-12-22", "2026-12-22", "22 dec"],
    ["2026-12-28", "2027-01-01", "28 dec 2026 t/m 1 jan 2027"],
  ])("%s tot %s", (from, to, expected) => expect(formatDayRange(from, to)).toBe(expected));
});

it("de periodefilters tellen mee als filter en onzin in de url wordt genegeerd", async () => {
  const load = (query: string) => loadLeadFilters(new URLSearchParams(query));
  expect(hasLeadFilters(await load("gewonnen=week"))).toBe(true);
  expect(hasLeadFilters(await load("binnengekomen=maand"))).toBe(true);
  expect(hasLeadFilters(await load("binnengekomen=eeuw&gewonnen="))).toBe(false);
});
