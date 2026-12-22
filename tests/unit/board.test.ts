import { describe, expect, it } from "vitest";
import { columnLimit, loadBoardParams, moveCard, neighbours, type BoardColumn } from "@/lib/board";
import { daysBetween } from "@/lib/dates";
import { positionBetween } from "@/server/pipeline/ordering";

const column = (id: string, leads: string, total = leads.length): BoardColumn => ({
  id,
  name: id,
  color: "#000000",
  type: "OPEN",
  total,
  leads: [...leads].map((lead) => ({
    id: lead,
    name: lead,
    company: null,
    ownerName: "Ivo",
    source: "LINKEDIN",
    daysInStage: 5,
    nextTask: null,
  })),
});
const show = (columns: BoardColumn[]) =>
  columns.map(({ leads, total }) => `${leads.map((lead) => lead.id).join("")}:${total}`).join(" ");
const board = [column("een", "abc"), column("twee", "xy", 9), column("leeg", "")];
const move = (leadId: string, fromStageId: string, stageId: string, place = {}) =>
  show(moveCard(board, { leadId, fromStageId, stageId, ...place }));

describe("moveCard", () => {
  it.each([
    ["bovenaan zonder buren", "twee", {}, "bc:2 axy:10 :0"],
    ["onder een kaart", "twee", { afterId: "x", beforeId: "y" }, "bc:2 xay:10 :0"],
    ["boven een kaart als de bovenbuur weg is", "twee", { afterId: "weg", beforeId: "y" }, "bc:2 xay:10 :0"],
    ["in een lege kolom", "leeg", {}, "bc:2 xy:9 a:1"],
    ["binnen de kolom", "een", { afterId: "c" }, "bca:3 xy:9 :0"],
    ["naar een onbekende fase: niets", "weg", {}, "abc:3 xy:9 :0"],
  ])("%s", (_name, stageId, place, expected) => expect(move("a", "een", stageId, place)).toBe(expected));

  it("zet de teller 'dagen in fase' alleen op nul bij een andere fase", () => {
    const daysOf = (stageId: string) =>
      moveCard(board, { leadId: "a", fromStageId: "een", stageId, afterId: "b" })
        .flatMap(({ leads }) => leads)
        .find(({ id }) => id === "a")?.daysInStage;
    expect(daysOf("twee")).toBe(0);
    expect(daysOf("een")).toBe(5);
  });

  it("twee keer toepassen geeft hetzelfde bord", () => {
    const step = { leadId: "a", fromStageId: "een", stageId: "twee", afterId: "x" };
    expect(show(moveCard(moveCard(board, step), step))).toBe("bc:2 xay:10 :0");
  });
});

describe("neighbours", () => {
  it.each([
    [0, null, "b"],
    [1, "b", "c"],
    [2, "c", null],
    [99, "c", null],
  ])("plek %i in een volledige kolom", (index, afterId, beforeId) =>
    expect(neighbours(board[0], "a", index)).toEqual({ afterId, beforeId }),
  );

  it("onderaan een deels geladen kolom blijft de kaart zichtbaar", () => {
    expect(neighbours(board[1], "a", 2)).toEqual({ afterId: "x", beforeId: "y" });
  });
});

describe("positionBetween", () => {
  it("ligt altijd tussen de buren, ook na duizend keer op dezelfde plek", () => {
    let below: string | null = null;
    for (let i = 0; i < 1000; i++) {
      const next = positionBetween(null, below);
      if (below) expect(next < below).toBe(true);
      below = next;
    }
    expect(below!.length).toBeLessThan(12);

    const above = positionBetween(null, null);
    let upper = positionBetween(above, null);
    for (let i = 0; i < 200; i++) {
      const next = positionBetween(above, upper);
      expect(above < next && next < upper).toBe(true);
      upper = next;
    }
  });

  it("twee gelijktijdige berekeningen botsen vrijwel nooit", () => {
    expect(new Set(Array.from({ length: 50 }, () => positionBetween("a0", "a1"))).size).toBeGreaterThan(45);
  });
});

describe("url en dagen", () => {
  it("leest 'Meer laden' uit de url en begrenst het", async () => {
    const { meer } = await loadBoardParams(new URLSearchParams("meer=een:100,twee:999999,drie:abc,vier,:5"));
    expect(meer).toEqual({ een: 100, twee: 999999 });
    expect(["een", "twee", "drie"].map((id) => columnLimit(meer, id))).toEqual([100, 1000, 50]);
    expect(columnLimit({ een: -5 }, "een")).toBe(50);
  });

  it("telt kalenderdagen, ook over de zomertijd en jaarwisseling", () => {
    expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2);
    expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
    expect(daysBetween("2026-12-22", "2026-12-22")).toBe(0);
  });
});
