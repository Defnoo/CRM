import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { StageEventSource } from "@/generated/prisma/client";
import { loadLeadFilters } from "@/lib/lead-filters";
import type { LeadSource } from "@/lib/leads";
import type { Period } from "@/lib/periods";
import type { OrgContext } from "@/server/context/org-context";
import { listLeads } from "@/server/leads/queries";
import { changeLeadStage, createLead, softDeleteLead } from "@/server/leads/service";
import { getDashboard } from "@/server/metrics/dashboard";
import { getBoard } from "@/server/pipeline/queries";
import { createTask, setTaskCompleted } from "@/server/tasks/service";
import { createMemberContext, createOrganization } from "../../helpers/factories";

/**
 * Een vaste dataset, met de hand uitgeteld. Het is woensdag 16 december 2026, 12:00 in Amsterdam:
 *  week = 14 t/m 16 dec (vorige: 7 t/m 9 dec), maand = 1 t/m 16 dec (vorige: 1 t/m 16 nov),
 *  30 dagen = 17 nov t/m 16 dec (vorige: 18 okt t/m 16 nov).
 */
const NOW = "2026-12-16T12:00:00+01:00";
let ctx: OrgContext;
let editor: OrgContext;
let viewer: OrgContext;
const ids: Record<string, string> = {};
let stages: Record<string, string>;

/** Alleen de klok staat stil; timers van de database lopen gewoon door. */
const at = (time: string) => vi.setSystemTime(new Date(time));

async function addLead(name: string, receivedAt: string, source: LeadSource, stage = "Nieuw", via?: StageEventSource) {
  at(receivedAt);
  const { id } = await createLead(ctx, { firstName: name, source, stageId: stages[stage] }, via);
  await ctx.db.lead.update({ where: { id }, data: { receivedAt: new Date(receivedAt) } });
  ids[name] = id;
}
async function move(name: string, stage: string, time: string) {
  at(time);
  await changeLeadStage(ctx, { leadId: ids[name], stageId: stages[stage] });
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOW) });
  ({ ctx } = await createOrganization());
  editor = await createMemberContext(ctx, "editor");
  viewer = await createMemberContext(ctx, "viewer");
  stages = Object.fromEntries((await ctx.db.pipelineStage.findMany()).map((stage) => [stage.name, stage.id]));

  await addLead("november", "2026-11-16T23:59:59+01:00", "EVENT"); //      alleen vorige maand en vorige 30 dagen
  await addLead("dag30", "2026-11-17T00:00:00+01:00", "EVENT"); //          30 dagen
  await addLead("eindnov", "2026-11-30T23:59:59+01:00", "REFERRAL"); //     30 dagen
  await addLead("begindec", "2026-12-01T00:00:00+01:00", "REFERRAL"); //    30 dagen, maand
  await addLead("vorigeweek", "2026-12-08T10:00:00+01:00", "LINKEDIN"); //  30 dagen, maand, vorige week
  await addLead("donderdag", "2026-12-10T10:00:00+01:00", "LINKEDIN"); //   30 dagen, maand
  await addLead("zondag", "2026-12-13T23:59:59+01:00", "LINKEDIN"); //      30 dagen, maand
  await addLead("maandag", "2026-12-14T00:00:00+01:00", "LINKEDIN"); //     alles
  await addLead("vandaag", "2026-12-16T11:00:00+01:00", "WEBSITE"); //      alles
  await addLead("import", "2026-12-15T10:00:00+01:00", "OTHER", "Gewonnen", "IMPORT"); // alles, maar niet gewonnen
  await addLead("weg", "2026-12-15T10:00:00+01:00", "OTHER"); //            verwijderd: telt nergens mee

  await move("eindnov", "Gewonnen", "2026-12-02T09:00:00+01:00"); // maand
  await move("eindnov", "Voorstel", "2026-12-03T09:00:00+01:00");
  await move("eindnov", "Gewonnen", "2026-12-15T09:00:00+01:00"); // tweede keer: niet nog eens
  await move("dag30", "Gewonnen", "2026-11-20T09:00:00+01:00"); //   30 dagen
  await move("zondag", "Gewonnen", "2026-12-14T00:00:00+01:00"); //  week
  await move("zondag", "Reactie", "2026-12-16T09:00:00+01:00"); //   heropend, blijft gewonnen in deze week
  await move("weg", "Gewonnen", "2026-12-15T11:00:00+01:00");
  await move("donderdag", "Verloren", "2026-12-15T11:00:00+01:00");
  at(NOW);
  await softDeleteLead(ctx, { leadId: ids.weg });

  // Open leads zonder taak: november, vorigeweek (taak afgerond) en vandaag. Met taak: begindec, maandag en zondag.
  await createTask(ctx, { title: "Te laat", dueDate: "2026-12-15", leadId: ids.begindec });
  await createTask(editor, { title: "Oudste", dueDate: "2026-12-01", leadId: ids.maandag });
  await createTask(ctx, { title: "Vandaag", dueDate: "2026-12-16", leadId: ids.zondag });
  await createTask(ctx, { title: "Morgen", dueDate: "2026-12-17", leadId: ids.zondag });
  const done = await createTask(ctx, { title: "Klaar", dueDate: "2026-12-10", leadId: ids.vorigeweek });
  await setTaskCompleted(ctx, done.id, true);
});
afterAll(() => void vi.useRealTimers());

const list = async (query: string) => listLeads(ctx, await loadLeadFilters(new URLSearchParams(query)));

describe("getDashboard", () => {
  it.each<[Period, { newLeads: number; previousNewLeads: number; won: number }]>([
    ["week", { newLeads: 3, previousNewLeads: 1, won: 1 }],
    ["maand", { newLeads: 7, previousNewLeads: 1, won: 2 }],
    ["30-dagen", { newLeads: 9, previousNewLeads: 1, won: 3 }],
  ])("%s klopt met de handtelling en met de lijst achter de tegel", async (period, expected) => {
    const data = await getDashboard(ctx, period);
    expect(data).toMatchObject(expected);
    expect((await list(`binnengekomen=${period}`)).total).toBe(expected.newLeads);
    expect((await list(`gewonnen=${period}`)).total).toBe(expected.won);
    for (const { source, count } of data.newLeadsPerSource) {
      expect((await list(`binnengekomen=${period}&bron=${source}`)).total, source).toBe(count);
    }
  });

  it("de momentopnames staan los van de periode", async () => {
    const data = await getDashboard(ctx, "week");
    const perStage = Object.fromEntries(data.leadsPerStage.map((stage) => [stage.name, stage.count]));
    expect(perStage).toEqual({
      Nieuw: 5, // november, begindec, vorigeweek, maandag, vandaag
      Benaderd: 0,
      Reactie: 1, // zondag
      "Gesprek gepland": 0,
      Voorstel: 0,
      Gewonnen: 3, // eindnov, dag30, import
      Verloren: 1, // donderdag
    });
    expect(data).toMatchObject({ totalLeads: 10, openLeads: 6, dueToday: 1, overdue: 2, withoutNextStep: 3 });
    const { leadsPerStage, openLeads, won, ...rest } = await getDashboard(ctx, "30-dagen");
    expect({ leadsPerStage, openLeads, withoutNextStep: rest.withoutNextStep }).toEqual({
      leadsPerStage: data.leadsPerStage,
      openLeads: data.openLeads,
      withoutNextStep: data.withoutNextStep,
    });
    expect(won).not.toBe(data.won);
  });

  it("zet bronnen op grootte en wat het langst wacht bovenaan", async () => {
    const data = await getDashboard(ctx, "maand");
    expect(data.newLeadsPerSource.map(({ source, count }) => [source, count])).toEqual([
      ["LINKEDIN", 4],
      ["REFERRAL", 1],
      ["WEBSITE", 1],
      ["OTHER", 1],
      ["COLD_OUTREACH", 0],
      ["EVENT", 0],
    ]);
    expect(data.overdueTasks.map((task) => [task.title, task.assigneeName])).toEqual([
      ["Oudste", editor.actor.name],
      ["Te laat", ctx.actor.name],
    ]);
    expect(data.waitingLeads.map((lead) => lead.name)).toEqual(["november", "vorigeweek", "vandaag"]);
  });

  it("is voor elke rol hetzelfde en toont niets van een andere organisatie", async () => {
    const own = await getDashboard(ctx, "maand");
    expect(await getDashboard(viewer, "maand")).toEqual(own);
    expect(await getDashboard(editor, "maand")).toEqual(own);
    const { ctx: other } = await createOrganization();
    expect(await getDashboard(other, "30-dagen")).toMatchObject({
      totalLeads: 0,
      newLeads: 0,
      previousNewLeads: 0,
      won: 0,
      dueToday: 0,
      overdue: 0,
      withoutNextStep: 0,
      overdueTasks: [],
      waitingLeads: [],
    });
  });

  it("het bord negeert de periodefilters uit de url", async () => {
    const filters = await loadLeadFilters(new URLSearchParams("gewonnen=week&binnengekomen=week"));
    const { columns } = await getBoard(ctx, filters, {});
    expect(columns.find((column) => column.name === "Nieuw")?.total).toBe(5);
  });
});
