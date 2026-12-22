import { beforeEach, describe, expect, it } from "vitest";
import { addDays, today } from "@/lib/dates";
import { loadLeadFilters } from "@/lib/lead-filters";
import type { OrgContext } from "@/server/context/org-context";
import { changeLeadStage, createLead, softDeleteLead } from "@/server/leads/service";
import { getBoard } from "@/server/pipeline/queries";
import { createTask } from "@/server/tasks/service";
import { createMemberContext, createOrganization } from "../../helpers/factories";

let ctx: OrgContext;
let stages: Record<string, string>;

beforeEach(async () => {
  ({ ctx } = await createOrganization());
  stages = Object.fromEntries((await ctx.db.pipelineStage.findMany()).map(({ name, id }) => [name, id]));
});

const add = async (firstName: string, stage = "Nieuw", by = ctx) =>
  (await createLead(by, { firstName, source: "LINKEDIN", stageId: stages[stage] })).id;
const board = async (query = "", limits = {}) =>
  getBoard(ctx, await loadLeadFilters(new URLSearchParams(query)), limits);
const names = async (stage = "Nieuw", query = "") =>
  (await board(query)).columns
    .find(({ name }) => name === stage)!
    .leads.map(({ name }) => name)
    .join("");
const move = (leadId: string, stage: string, place = {}) =>
  changeLeadStage(ctx, { leadId, stageId: stages[stage], ...place });

describe("volgorde op het bord", () => {
  it("nieuwe leads komen bovenaan; verplaatsen zet een kaart op de gekozen plek", async () => {
    const [c, b, a] = [await add("C"), await add("B"), await add("A")];
    expect(await names()).toBe("ABC");
    await move(a, "Nieuw", { afterId: b, beforeId: c });
    expect(await names()).toBe("BAC");
    await move(c, "Nieuw", { beforeId: b });
    expect(await names()).toBe("CBA");
    await move(c, "Nieuw", { afterId: a });
    expect(await names()).toBe("BAC");

    const [y, x] = [await add("Y", "Benaderd"), await add("X", "Benaderd")];
    await move(b, "Benaderd", { afterId: x, beforeId: y });
    expect([await names(), await names("Benaderd")]).toEqual(["AC", "XBY"]);
    await move(a, "Benaderd");
    expect(await names("Benaderd")).toBe("AXBY");
  });

  it("alleen de volgorde wijzigen telt niet als fasewissel", async () => {
    const [b, a] = [await add("B"), await add("A")];
    const before = await ctx.db.lead.findUniqueOrThrow({ where: { id: b } });
    await move(b, "Nieuw", { beforeId: a });
    const after = await ctx.db.lead.findUniqueOrThrow({ where: { id: b } });
    expect(after.stageChangedAt).toEqual(before.stageChangedAt);
    expect(await ctx.db.leadStageEvent.count({ where: { leadId: b } })).toBe(1);
    expect(await ctx.db.activity.count({ where: { leadId: b } })).toBe(1);
    const audit = await ctx.db.auditLog.findMany({ where: { entityId: b }, orderBy: { id: "asc" } });
    expect(audit.map(({ action }) => action)).toEqual(["lead.created", "lead.reordered"]);
    expect(audit[1].changes).toEqual({ position: [before.position, after.position] });
  });

  it("houdt rekening met kaarten die door een filter onzichtbaar zijn", async () => {
    const editor = await createMemberContext(ctx, "editor");
    const c = await add("C");
    await add("H", "Nieuw", editor); // hangt tussen A en C, maar is weggefilterd
    const a = await add("A");
    expect(await names("Nieuw", `eigenaar=${ctx.actor.userId}`)).toBe("AC");
    const x = await add("X");
    await move(x, "Nieuw", { afterId: a, beforeId: c });
    expect(await names()).toBe("AXHC");
  });

  it("een buur die net verplaatst of verwijderd is, of van een ander is, breekt niets", async () => {
    const [c, b, a] = [await add("C"), await add("B"), await add("A")];
    await move(b, "Benaderd");
    await move(a, "Nieuw", { afterId: b, beforeId: c });
    expect(await names()).toBe("AC");
    await softDeleteLead(ctx, { leadId: c });
    await move(b, "Nieuw", { afterId: c, beforeId: c });
    expect(await names()).toBe("BA");

    const { ctx: other } = await createOrganization();
    const foreign = (await createLead(other, { firstName: "Vreemd", source: "OTHER" })).id;
    await move(a, "Benaderd", { afterId: foreign, beforeId: foreign });
    expect(await names("Benaderd")).toBe("A");
    await expect(changeLeadStage(other, { leadId: a, stageId: stages.Nieuw })).rejects.toThrow(/bestaat niet/);
  });

  it("tegelijk op dezelfde plek neerzetten geeft verschillende posities", async () => {
    const ids = [];
    for (const name of "ABCDEF") ids.push(await add(name));
    const anchor = await add("X", "Benaderd");
    await Promise.all(ids.map((id) => move(id, "Benaderd", { afterId: anchor })));
    const rows = await ctx.db.lead.findMany({ where: { stageId: stages.Benaderd } });
    expect(new Set(rows.map(({ position }) => position)).size).toBe(7);
    expect((await names("Benaderd"))[0]).toBe("X");
  });
});

describe("getBoard", () => {
  it("toont alle fases op volgorde, met kaartgegevens en de eerstvolgende taak", async () => {
    const id = await add("Jan");
    const now = today("Europe/Amsterdam");
    await createTask(ctx, { title: "Later", dueDate: addDays(now, 5), leadId: id });
    await createTask(ctx, { title: "Eerst", dueDate: now, leadId: id });
    await ctx.db.lead.update({ where: { id }, data: { stageChangedAt: new Date(Date.now() - 3 * 86_400_000) } });
    const { columns } = await board();
    expect(columns.map(({ name }) => name)).toEqual([
      "Nieuw",
      "Benaderd",
      "Reactie",
      "Gesprek gepland",
      "Voorstel",
      "Gewonnen",
      "Verloren",
    ]);
    expect(columns[0]).toMatchObject({
      total: 1,
      leads: [{ name: "Jan", ownerName: ctx.actor.name, daysInStage: 3, nextTask: { title: "Eerst", dueDate: now } }],
    });
  });

  it("gewonnen en verloren: alleen de laatste 30 dagen; open leads altijd", async () => {
    const old = new Date(Date.now() - 31 * 86_400_000);
    for (const stage of ["Nieuw", "Gewonnen", "Verloren"]) {
      const id = await add("O", stage);
      await ctx.db.lead.update({ where: { id }, data: { stageChangedAt: old } });
      await add("N", stage);
    }
    expect([await names(), await names("Gewonnen"), await names("Verloren")]).toEqual(["NO", "N", "N"]);
  });

  it("laadt 50 kaarten, telt alles en laadt per kolom meer", async () => {
    const position = (index: number) => `a${"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"[index]}`;
    await ctx.db.lead.createMany({
      data: Array.from({ length: 60 }, (_, index) => ({
        organizationId: ctx.organization.id,
        firstName: `Lead ${index}`,
        source: "OTHER" as const,
        ownerId: ctx.actor.userId,
        stageId: stages.Nieuw,
        position: position(index),
      })),
    });
    const [first] = (await board()).columns;
    expect([first.total, first.leads.length, first.leads[49].name]).toEqual([60, 50, "Lead 49"]);
    const [more] = (await board("", { [stages.Nieuw]: 100 })).columns;
    expect([more.total, more.leads.length]).toEqual([60, 60]);
    const [found] = (await board("zoek=59")).columns;
    expect(found).toMatchObject({ total: 1, leads: [{ name: "Lead 59" }] });
  });

  it("negeert filters die alleen in de leadlijst bestaan en verbergt verwijderde leads", async () => {
    await add("A");
    await softDeleteLead(ctx, { leadId: await add("B") });
    expect(await names("Nieuw", `fase=${stages.Verloren}&stap=geen`)).toBe("A");
  });
});
