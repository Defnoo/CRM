import { beforeAll, describe, expect, it } from "vitest";
import { addDays, endOfWeek, today } from "@/lib/dates";
import { loadLeadFilters } from "@/lib/lead-filters";
import type { OpenTaskTab } from "@/lib/tasks";
import type { OrgContext } from "@/server/context/org-context";
import { listLeads, searchLeads } from "@/server/leads/queries";
import { changeLeadStage, createLead, restoreLead, softDeleteLead } from "@/server/leads/service";
import { listMembers } from "@/server/members/queries";
import { removeMember, updateMemberRole } from "@/server/members/service";
import { countDueTasks, listLeadTasks, listTasks } from "@/server/tasks/queries";
import { createTask, deleteTask, setTaskCompleted, updateTask } from "@/server/tasks/service";
import { createMemberContext, createOrganization } from "../../helpers/factories";

let owner: OrgContext;
let editor: OrgContext;
let viewer: OrgContext;
const TODAY = today("Europe/Amsterdam");

beforeAll(async () => {
  ({ ctx: owner } = await createOrganization());
  editor = await createMemberContext(owner, "editor");
  viewer = await createMemberContext(owner, "viewer");
});

const newLead = (ctx = owner) => createLead(ctx, { firstName: "Jan", company: "Bakkerij", source: "LINKEDIN" });
const actionsOf = async (entityId: string) =>
  (await owner.db.auditLog.findMany({ where: { entityId }, orderBy: { id: "asc" } })).map((entry) => entry.action);
const memberIdOf = async (ctx: OrgContext) =>
  (await ctx.db.member.findFirstOrThrow({ where: { userId: ctx.actor.userId } })).id;
const all = (ctx: OrgContext, tab: OpenTaskTab | "afgerond") => listTasks(ctx, { tab, onlyMine: false, limit: 50 });

describe("taken aanmaken en wijzigen", () => {
  it("is standaard voor jezelf en houdt datum en tijd exact vast", async () => {
    const { id: leadId } = await newLead();
    const { id } = await createTask(editor, { title: "Bellen", dueDate: "2026-03-29", dueTime: "02:30", leadId });
    const { tasks } = await listLeadTasks(owner, leadId);
    expect(tasks).toMatchObject([
      { id, dueDate: "2026-03-29", dueTime: "02:30", assigneeId: editor.actor.userId, lead: { name: "Jan" } },
    ]);
    await updateTask(owner, { taskId: id, dueTime: null, title: "Mailen" });
    await updateTask(owner, { taskId: id, dueDate: "2026-03-29", title: "Mailen" }); // geen echte wijziging
    const audit = await owner.db.auditLog.findMany({ where: { entityId: id }, orderBy: { id: "asc" } });
    expect(audit.map((entry) => entry.action)).toEqual(["task.created", "task.updated"]);
    expect(audit[1].changes).toEqual({ dueTime: ["02:30", null], title: ["Bellen", "Mailen"] });
    const outbox = await owner.db.outboxEvent.findMany({ where: { aggregateId: id } });
    expect(JSON.stringify(outbox)).not.toMatch(/Bellen|Mailen/);
  });

  it("weigert een kijker, een buitenstaander en een vreemde of verwijderde lead", async () => {
    const { ctx: other } = await createOrganization();
    const base = { title: "Bellen", dueDate: TODAY };
    for (const assigneeId of [viewer.actor.userId, other.actor.userId]) {
      await expect(createTask(owner, { ...base, assigneeId })).rejects.toMatchObject({
        fieldErrors: { assigneeId: expect.any(String) },
      });
    }
    const { id: foreignLead } = await newLead(other);
    const { id: deletedLead } = await newLead();
    await softDeleteLead(owner, { leadId: deletedLead });
    const { id: taskId } = await createTask(owner, base);
    for (const leadId of [foreignLead, deletedLead]) {
      const error = { fieldErrors: { leadId: expect.any(String) } };
      await expect(createTask(owner, { ...base, leadId })).rejects.toMatchObject(error);
      await expect(updateTask(owner, { taskId, leadId })).rejects.toMatchObject(error);
    }
  });

  it("afvinken telt één keer, is terug te draaien en verwijderen is definitief", async () => {
    const { id } = await createTask(owner, { title: "Eenmalig", dueDate: TODAY });
    await Promise.all([1, 2, 3].map(() => setTaskCompleted(editor, id, true)));
    const done = (await all(owner, "afgerond")).tasks.find((task) => task.id === id);
    expect(done).toMatchObject({ completedByName: editor.actor.name, assigneeId: owner.actor.userId });
    await setTaskCompleted(owner, id, false);
    expect((await all(owner, "vandaag")).tasks.map((task) => task.id)).toContain(id);
    await deleteTask(owner, { taskId: id });
    expect(await actionsOf(id)).toEqual(["task.created", "task.completed", "task.reopened", "task.deleted"]);
    await expect(setTaskCompleted(owner, id, true)).rejects.toThrow(/bestaat niet/);
  });
});

describe("tabbladen en badge", () => {
  it("elke open taak staat in precies één tabblad", async () => {
    const { ctx } = await createOrganization();
    const colleague = await createMemberContext(ctx, "editor");
    const days = [-30, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 40];
    for (const day of days) await createTask(ctx, { title: `${day}`, dueDate: addDays(TODAY, day) });
    await createTask(colleague, { title: "collega", dueDate: TODAY });
    const { id } = await createTask(ctx, { title: "klaar", dueDate: TODAY });
    await setTaskCompleted(ctx, id, true);

    const mine = await listTasks(ctx, { tab: "week", onlyMine: true, limit: 50 });
    expect(mine.counts.achterstallig).toBe(2);
    expect(mine.counts.vandaag).toBe(1);
    expect(Object.values(mine.counts).reduce((sum, count) => sum + count)).toBe(days.length);
    expect(mine.tasks.every((task) => task.dueDate > TODAY && task.dueDate <= endOfWeek(TODAY))).toBe(true);
    expect((await all(ctx, "vandaag")).counts.vandaag).toBe(2);
    expect((await all(ctx, "afgerond")).tasks.map((task) => task.title)).toEqual(["klaar"]);
    expect(await countDueTasks(ctx)).toBe(3);
    expect(await countDueTasks(colleague)).toBe(1);
  });

  it("sorteert op datum en tijd, taken zonder tijd als laatste, en bladert", async () => {
    const { ctx } = await createOrganization();
    for (const dueTime of [null, "14:00", "09:00"]) {
      await createTask(ctx, { title: dueTime ?? "geen", dueDate: TODAY, dueTime });
    }
    expect((await all(ctx, "vandaag")).tasks.map((task) => task.title)).toEqual(["09:00", "14:00", "geen"]);
    const page = await listTasks(ctx, { tab: "vandaag", onlyMine: true, limit: 2 });
    expect(page).toMatchObject({ hasMore: true, tasks: [{ title: "09:00" }, { title: "14:00" }] });
  });

  it("taken van een verwijderde lead verdwijnen en komen bij herstel terug", async () => {
    const { ctx } = await createOrganization();
    const { id: leadId } = await newLead(ctx);
    const { id: taskId } = await createTask(ctx, { title: "Bellen", dueDate: TODAY, leadId });
    await softDeleteLead(ctx, { leadId });
    expect(await countDueTasks(ctx)).toBe(0);
    expect(await all(ctx, "vandaag")).toMatchObject({ tasks: [], counts: { vandaag: 0 } });
    await expect(setTaskCompleted(ctx, taskId, true)).rejects.toThrow(/bestaat niet/);
    await restoreLead(ctx, { leadId });
    expect(await countDueTasks(ctx)).toBe(1);
  });
});

describe("open leads zonder volgende stap", () => {
  it("telt alleen open leads zonder openstaande taak", async () => {
    const { ctx } = await createOrganization();
    const [planned, forgotten, won] = [await newLead(ctx), await newLead(ctx), await newLead(ctx)];
    const wonStage = await ctx.db.pipelineStage.findFirstOrThrow({ where: { type: "WON" } });
    await changeLeadStage(ctx, { leadId: won.id, stageId: wonStage.id });
    const { id: taskId } = await createTask(ctx, { title: "Bellen", dueDate: TODAY, leadId: planned.id });
    const without = async () => {
      const result = await listLeads(ctx, await loadLeadFilters(new URLSearchParams("stap=geen")));
      expect((await all(ctx, "vandaag")).leadsWithoutNextStep).toBe(result.total);
      return result.leads.map((lead) => lead.id).sort();
    };
    expect(await without()).toEqual([forgotten.id]);
    const list = await listLeads(ctx, await loadLeadFilters(new URLSearchParams()));
    expect(list.leads.find((lead) => lead.id === planned.id)?.nextTask).toMatchObject({ title: "Bellen" });
    await setTaskCompleted(ctx, taskId, true);
    expect(await without()).toEqual([planned.id, forgotten.id].sort());
  });

  it("leads zoeken voor een taak blijft binnen de organisatie", async () => {
    const { ctx } = await createOrganization();
    const { id } = await newLead(ctx);
    expect(await searchLeads(ctx, "bakkerij jan")).toEqual([{ id, name: "Jan", company: "Bakkerij" }]);
    expect(await searchLeads(ctx, "%")).toEqual([]);
  });
});

describe("taken overdragen", () => {
  it("verplicht een nieuwe persoon bij verwijderen, ook met alleen afgeronde taken", async () => {
    const { ctx } = await createOrganization();
    const leaving = await createMemberContext(ctx, "editor");
    const { id } = await createTask(leaving, { title: "Klaar", dueDate: TODAY });
    await setTaskCompleted(leaving, id, true);
    expect((await listMembers(ctx)).find((member) => member.userId === leaving.actor.userId)?.hasWork).toBe(true);
    const memberId = await memberIdOf(leaving);
    await expect(removeMember(ctx, { memberId })).rejects.toThrow(/leads of taken/);
    await removeMember(ctx, { memberId, transferToUserId: ctx.actor.userId });
    expect((await all(ctx, "afgerond")).tasks).toMatchObject([
      { assigneeId: ctx.actor.userId, completedByName: leaving.actor.name },
    ]);
  });

  it("wie alleen-lezen wordt, houdt geen taken over", async () => {
    const { ctx } = await createOrganization();
    const colleague = await createMemberContext(ctx, "editor");
    await createTask(colleague, { title: "Open", dueDate: TODAY });
    const memberId = await memberIdOf(colleague);
    await updateMemberRole(ctx, { memberId, role: "viewer", transferToUserId: ctx.actor.userId });
    expect(await countDueTasks(ctx)).toBe(1);
  });
});
