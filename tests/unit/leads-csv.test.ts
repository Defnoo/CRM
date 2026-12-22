import { expect, it } from "vitest";
import { leadsToCsv } from "@/lib/leads-csv";

const lead = {
  firstName: "Jan",
  lastName: null,
  company: null,
  jobTitle: null,
  email: null,
  phone: null,
  linkedinUrl: null,
  website: null,
  notes: null,
  receivedAt: new Date("2026-12-21T23:30:00Z"),
  source: "LINKEDIN" as const,
  sourceDetail: null,
  lostReasonText: "te duur",
  lastActivityAt: null,
  stage: { name: "Nieuw", type: "OPEN" as const },
  lostReason: { label: "Prijs" },
  owner: { user: { name: "Consultant" } },
  tags: [],
};
const cells = (overrides: Partial<typeof lead>) =>
  leadsToCsv([{ ...lead, ...overrides }], "Europe/Amsterdam")
    .trimEnd()
    .split("\r\n")[1]
    .split(";");

it("toont datums in de tijdzone van de organisatie en de verliesreden alleen bij een verloren lead", () => {
  expect(cells({})).toEqual([..."Jan;;;;;;;;".split(";"), "22-12-2026", "LinkedIn", "Nieuw", "", "Consultant", "", ""]);
  const lost = { name: "Verloren", type: "LOST" };
  expect(cells({ stage: lost as unknown as typeof lead.stage })[12]).toBe("Prijs: te duur");
});

it.each([
  ["=1+1", "'=1+1"],
  ["@SUM(A1)", "'@SUM(A1)"],
  ["+1+cmd|x", "'+1+cmd|x"],
  ["-2+3", "'-2+3"],
  ["+31 6 1234", "+31 6 1234"],
  ["+32 (0)2-123.45", "+32 (0)2-123.45"],
  ["- streepje", "'- streepje"],
  ["a=b", "a=b"],
])("maakt van %s geen formule", (input, expected) => {
  expect(cells({ firstName: input })[0]).toBe(expected);
});
