import { describe, expect, it } from "vitest";
import { addDays, endOfWeek, formatDay, formatDayRelative, today } from "@/lib/dates";
import { createTaskSchema, updateTaskSchema } from "@/lib/schemas/task";
import { dueState, dueText, followUpOptions, OPEN_TASK_TABS, tabRange } from "@/lib/tasks";

const TZ = "Europe/Amsterdam";

describe("kalenderdatums", () => {
  it("vandaag volgt de tijdzone van de organisatie, ook rond middernacht", () => {
    expect(today(TZ, new Date("2026-12-21T22:59:59Z"))).toBe("2026-12-21");
    expect(today(TZ, new Date("2026-12-21T23:00:00Z"))).toBe("2026-12-22");
    expect(today(TZ, new Date("2026-07-01T22:00:00Z"))).toBe("2026-07-02");
  });

  it.each([
    ["2026-12-31", 1, "2027-01-01"],
    ["2028-02-28", 1, "2028-02-29"],
    ["2026-03-28", 2, "2026-03-30"], // zomertijd
    ["2026-10-24", 2, "2026-10-26"], // wintertijd
    ["2026-01-01", -1, "2025-12-31"],
  ])("%s plus %i dagen", (date, days, expected) => expect(addDays(date, days)).toBe(expected));

  it.each([
    ["2026-12-21", "2026-12-27"], // maandag
    ["2026-12-26", "2026-12-27"],
    ["2026-12-27", "2026-12-27"], // zondag
    ["2026-12-28", "2027-01-03"],
  ])("de week van %s eindigt op %s", (date, expected) => expect(endOfWeek(date)).toBe(expected));

  it("toont dagen in gewone taal", () => {
    expect(formatDay("2026-12-23")).toBe("wo 23 dec 2026");
    expect(formatDayRelative("2026-12-22", "2026-12-22")).toBe("Vandaag");
    expect(formatDayRelative("2026-12-23", "2026-12-22")).toBe("Morgen");
    expect(formatDayRelative("2026-12-21", "2026-12-22")).toBe("Gisteren");
    expect(formatDayRelative("2026-12-31", "2026-12-22")).toBe("do 31 dec 2026");
  });
});

describe("tabbladen", () => {
  it.each(["2026-12-21", "2026-12-22", "2026-12-26", "2026-12-27"])("op %s valt elke dag in precies één tab", (now) => {
    for (let offset = -20; offset <= 20; offset++) {
      const date = addDays(now, offset);
      const tabs = OPEN_TASK_TABS.filter((tab) => {
        const { from, to } = tabRange(tab, now);
        return (!from || date >= from) && (!to || date <= to);
      });
      expect(tabs, date).toHaveLength(1);
    }
  });

  it("op zondag is 'Deze week' leeg en begint 'Later' op maandag", () => {
    const { from, to } = tabRange("week", "2026-12-27");
    expect(from! > to!).toBe(true);
    expect(tabRange("later", "2026-12-27")).toEqual({ from: "2026-12-28" });
  });

  it("status en tekst van de vervaldatum", () => {
    expect(["2026-12-21", "2026-12-22", "2026-12-23"].map((date) => dueState(date, "2026-12-22"))).toEqual([
      "overdue",
      "today",
      "future",
    ]);
    expect(dueText({ dueDate: "2026-12-22", dueTime: "14:00" }, "2026-12-22")).toBe("Vandaag, 14:00");
    expect(followUpOptions("2026-12-22").map((option) => option.date)).toEqual([
      "2026-12-23",
      "2026-12-25",
      "2026-12-29",
    ]);
  });
});

describe("invoer van een taak", () => {
  const errors = (input: object) => {
    const { error } = createTaskSchema.safeParse({ title: "Bellen", dueDate: "2026-12-22", ...input });
    return [...new Set(error?.issues.map((issue) => issue.path.join(".")))];
  };

  it("titel en een bestaande datum zijn verplicht", () => {
    expect(errors({})).toEqual([]);
    expect(errors({ title: "  " })).toEqual(["title"]);
    expect(errors({ dueDate: "2026-02-30" })).toEqual(["dueDate"]);
    expect(errors({ dueDate: "" })).toEqual(["dueDate"]);
    expect(errors({ dueTime: "25:00" })).toEqual(["dueTime"]);
  });

  it("lege tijd wordt null en een ontbrekend veld blijft ontbreken", () => {
    expect(updateTaskSchema.parse({ taskId: "a", dueTime: "" })).toEqual({ taskId: "a", dueTime: null });
    expect(createTaskSchema.parse({ title: "a", dueDate: "2026-12-22", organizationId: "x" })).not.toHaveProperty(
      "organizationId",
    );
  });
});
