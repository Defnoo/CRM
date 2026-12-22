import { beforeAll, describe, expect, it } from "vitest";
import { loadLeadFilters } from "@/lib/lead-filters";
import { createLeadSchema } from "@/lib/schemas/lead";
import { getTimeline } from "@/server/activities/queries";
import { createActivity, deleteActivity, updateActivity } from "@/server/activities/service";
import type { OrgContext } from "@/server/context/org-context";
import { basePrisma } from "@/server/db/client";
import { getLead, listLeads } from "@/server/leads/queries";
import {
  changeLeadStage,
  createLead,
  restoreLead,
  softDeleteLead,
  updateLead,
  upsertLeadByEmail,
} from "@/server/leads/service";
import { removeMember, updateMemberRole } from "@/server/members/service";
import { createMemberContext, createOrganization } from "../../helpers/factories";

let owner: OrgContext;
let editor: OrgContext;
let viewer: OrgContext;
const stages: Record<string, string> = {};

beforeAll(async () => {
  ({ ctx: owner } = await createOrganization());
  editor = await createMemberContext(owner, "editor");
  viewer = await createMemberContext(owner, "viewer");
  for (const stage of await owner.db.pipelineStage.findMany()) stages[stage.name] = stage.id;
});

const input = (values: object = {}) => createLeadSchema.parse({ firstName: "Jan", source: "LINKEDIN", ...values });
const email = () => `${crypto.randomUUID()}@example.test`;
const auditOf = (entityId: string) => owner.db.auditLog.findMany({ where: { entityId }, orderBy: { id: "asc" } });
const eventsOf = (leadId: string) =>
  owner.db.leadStageEvent.findMany({ where: { leadId }, orderBy: { changedAt: "asc" } });
const fieldErrors = (fields: object) => ({ fieldErrors: fields });

describe("createLead", () => {
  it("vult de standaardwaarden in en legt event, tijdlijn, audit en outbox vast", async () => {
    const { id } = await createLead(
      editor,
      input({ lastName: "Jansen", email: " Jan@Example.TEST ", phone: "0612345678", tags: ["Warm", "warm", "Bouw"] }),
    );
    const lead = await owner.db.lead.findUniqueOrThrow({
      where: { id },
      include: { tags: { include: { tag: true } }, activities: true },
    });
    expect(lead).toMatchObject({
      stageId: stages.Nieuw,
      ownerId: editor.actor.userId,
      createdById: editor.actor.userId,
      emailNormalized: "jan@example.test",
      phone: "06 12345678",
      phoneE164: "+31612345678",
      lastActivityAt: null,
    });
    expect(lead.tags.map(({ tag }) => tag.name.toLowerCase()).sort()).toEqual(["bouw", "warm"]);
    expect(lead.activities).toMatchObject([{ type: "SYSTEM", metadata: { event: "lead_created", stage: "Nieuw" } }]);
    expect(await eventsOf(id)).toMatchObject([{ fromStageId: null, toStageId: stages.Nieuw, source: "USER" }]);
    expect(await auditOf(id)).toMatchObject([{ action: "lead.created", actorId: editor.actor.userId }]);
    const outbox = await owner.db.outboxEvent.findMany({ where: { aggregateId: id } });
    expect(outbox).toMatchObject([{ type: "lead.created", payload: { stageId: stages.Nieuw, source: "USER" } }]);
    expect(JSON.stringify(outbox)).not.toContain("jan@");
  });

  it("zet nieuwe leads bovenaan de kolom, ook na heel veel toevoegingen", async () => {
    const { ctx } = await createOrganization();
    const ids: string[] = [];
    for (let i = 0; i < 70; i++) ids.unshift((await createLead(ctx, input())).id);
    const board = await ctx.db.lead.findMany({ orderBy: { position: "asc" }, select: { id: true } });
    expect(board.map((lead) => lead.id)).toEqual(ids);
  });

  it("weigert een dubbel e-mailadres, ook bij gelijktijdige verzoeken", async () => {
    const address = email();
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => createLead(owner, input({ email: address }))),
    );
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    await expect(createLead(owner, input({ email: address.toUpperCase() }))).rejects.toMatchObject(
      fieldErrors({ email: "Deze lead bestaat al" }),
    );
    // Hetzelfde adres mag wel bij een andere klant.
    const { ctx: other } = await createOrganization();
    await expect(createLead(other, input({ email: address }))).resolves.toBeTruthy();
  });

  it("weigert een alleen-lezen lid of een buitenstaander als eigenaar en een fase van een ander", async () => {
    const { ctx: other } = await createOrganization();
    const otherStage = await other.db.pipelineStage.findFirstOrThrow();
    for (const ownerId of [viewer.actor.userId, other.actor.userId, "bestaat-niet"]) {
      await expect(createLead(owner, input({ ownerId }))).rejects.toMatchObject(
        fieldErrors({ ownerId: expect.any(String) }),
      );
    }
    await expect(createLead(owner, input({ stageId: otherStage.id }))).rejects.toMatchObject(
      fieldErrors({ stageId: expect.any(String) }),
    );
  });

  it("gelijktijdig dezelfde nieuwe tag levert één tag op", async () => {
    await Promise.all(["Samen", "samen", "SAMEN"].map((tag) => createLead(owner, input({ tags: [tag] }))));
    expect(await owner.db.tag.count({ where: { name: { equals: "samen", mode: "insensitive" } } })).toBe(1);
  });
});

describe("upsertLeadByEmail", () => {
  it("laat een bestaande lead ongewijzigd en maakt anders een nieuwe met de juiste bron", async () => {
    const address = email();
    const first = await upsertLeadByEmail(owner, input({ email: address }), "IMPORT");
    expect(first.status).toBe("created");
    expect(await eventsOf(first.id)).toMatchObject([{ source: "IMPORT" }]);
    const second = await upsertLeadByEmail(owner, input({ firstName: "Anders", email: address }), "IMPORT");
    expect(second).toEqual({ id: first.id, status: "existing" });
    expect(await getLead(owner, first.id)).toMatchObject({ firstName: "Jan" });
  });
});

describe("updateLead", () => {
  it("legt alleen echte wijzigingen vast, met oude en nieuwe waarde", async () => {
    const { id } = await createLead(owner, input({ company: "Oud BV", tags: ["Eén", "Twee"] }));
    await updateLead(owner, { leadId: id, firstName: "Jan", company: "Nieuw BV", tags: ["Twee", "Drie"] });
    await updateLead(owner, { leadId: id, company: "Nieuw BV" });
    const audit = await auditOf(id);
    expect(audit).toHaveLength(2);
    expect(audit[1]).toMatchObject({ action: "lead.updated" });
    expect(Object.keys(audit[1].changes as object).sort()).toEqual(["company", "tags"]);
    expect(audit[1].changes).toMatchObject({ company: ["Oud BV", "Nieuw BV"] });
    expect((await getLead(owner, id))?.tags).toEqual(["Drie", "Twee"]);
    expect(await owner.db.activity.count({ where: { leadId: id } })).toBe(1); // geen tijdlijnregel per veld
  });

  it("zet een eigenaarswissel in de tijdlijn", async () => {
    const { id } = await createLead(owner, input());
    await updateLead(owner, { leadId: id, ownerId: editor.actor.userId });
    const { items } = await getTimeline(owner, id, { limit: 10 });
    expect(items[0].system).toEqual({ event: "owner_changed", from: owner.actor.name, to: editor.actor.name });
  });

  it("laat een lead nooit zonder naam, bedrijf en e-mail achter", async () => {
    const { id } = await createLead(owner, input());
    await expect(updateLead(owner, { leadId: id, firstName: null })).rejects.toMatchObject(
      fieldErrors({ firstName: expect.any(String) }),
    );
    await updateLead(owner, { leadId: id, firstName: null, company: "Bedrijf" });
  });

  it("weigert het e-mailadres van een andere lead", async () => {
    const address = email();
    await createLead(owner, input({ email: address }));
    const { id } = await createLead(owner, input());
    await expect(updateLead(owner, { leadId: id, email: address })).rejects.toMatchObject(
      fieldErrors({ email: "Deze lead bestaat al" }),
    );
  });
});

describe("changeLeadStage", () => {
  it("legt de wissel vast met verliesreden, en wist die bij heropenen", async () => {
    const { id } = await createLead(owner, input());
    const reason = await owner.db.lostReason.findFirstOrThrow({ where: { label: "Geen budget" } });
    await changeLeadStage(owner, {
      leadId: id,
      stageId: stages.Verloren,
      lostReasonId: reason.id,
      lostReasonText: "Pas in 2027",
    });
    expect((await getLead(owner, id))?.lostReason).toBe("Geen budget: Pas in 2027");
    await changeLeadStage(owner, { leadId: id, stageId: stages.Benaderd, lostReasonId: reason.id });
    expect(await owner.db.lead.findUnique({ where: { id } })).toMatchObject({
      stageId: stages.Benaderd,
      lostReasonId: null,
      lostReasonText: null,
    });
    expect(await eventsOf(id)).toMatchObject([
      { fromStageId: null, toStageId: stages.Nieuw },
      { fromStageId: stages.Nieuw, toStageId: stages.Verloren },
      { fromStageId: stages.Verloren, toStageId: stages.Benaderd },
    ]);
  });

  it("dezelfde fase is geen wissel, en van twee gelijktijdige wissels blijft er één sluitende historie over", async () => {
    const { id } = await createLead(owner, input());
    await changeLeadStage(owner, { leadId: id, stageId: stages.Nieuw });
    expect(await eventsOf(id)).toHaveLength(1);
    await Promise.allSettled(
      [stages.Benaderd, stages.Reactie].map((stageId) => changeLeadStage(owner, { leadId: id, stageId })),
    );
    const events = await eventsOf(id);
    for (let i = 1; i < events.length; i++) expect(events[i].fromStageId).toBe(events[i - 1].toStageId);
    expect((await getLead(owner, id))?.stageId).toBe(events.at(-1)?.toStageId);
  });
});

describe("verwijderen en herstellen", () => {
  it("maakt een lead onvindbaar en herstelt hem compleet", async () => {
    const address = email();
    const { id } = await createLead(owner, input({ email: address, tags: ["Blijft"] }));
    await softDeleteLead(owner, { leadId: id });
    expect(await getLead(owner, id)).toBeNull();
    await expect(updateLead(owner, { leadId: id, company: "x" })).rejects.toThrow();
    await expect(createActivity(owner, { leadId: id, type: "CALL", body: null, isInternal: false })).rejects.toThrow();
    await expect(softDeleteLead(owner, { leadId: id })).rejects.toThrow();
    await restoreLead(owner, { leadId: id });
    expect(await getLead(owner, id)).toMatchObject({ email: address, tags: ["Blijft"] });
    await expect(restoreLead(owner, { leadId: id })).rejects.toThrow();
  });

  it("kan niet herstellen als het e-mailadres intussen opnieuw is gebruikt", async () => {
    const address = email();
    const { id } = await createLead(owner, input({ email: address }));
    await softDeleteLead(owner, { leadId: id });
    await createLead(owner, input({ email: address }));
    await expect(restoreLead(owner, { leadId: id })).rejects.toThrow(/e-mailadres/);
  });
});

describe("contactmomenten", () => {
  const call = (leadId: string, occurredAt?: Date) => ({
    leadId,
    type: "CALL" as const,
    body: null,
    isInternal: false,
    occurredAt,
  });
  const note = (leadId: string) => ({ leadId, type: "NOTE" as const, body: "Vertrouwelijk", isInternal: true });

  it("houdt het laatste contact bij, ook bij achteraf loggen en verwijderen", async () => {
    const { id } = await createLead(owner, input());
    const last = async () => (await owner.db.lead.findUniqueOrThrow({ where: { id } })).lastActivityAt?.toISOString();
    const [older, newer] = [new Date("2026-12-01T10:00:00Z"), new Date("2026-12-10T10:00:00Z")];
    const newest = await createActivity(owner, call(id, newer));
    await createActivity(owner, call(id, older));
    expect(await last()).toBe(newer.toISOString());
    await deleteActivity(owner, { activityId: newest.id });
    expect(await last()).toBe(older.toISOString());
  });

  it("toont een interne notitie alleen aan de eigenaar, ook als het filter ontbreekt", async () => {
    const { id } = await createLead(owner, input());
    const { id: activityId } = await createActivity(owner, note(id));
    expect((await getTimeline(owner, id, { limit: 10 })).items).toHaveLength(2);
    expect((await owner.db.lead.findUniqueOrThrow({ where: { id } })).lastActivityAt).toBeNull();
    for (const ctx of [editor, viewer]) {
      expect(JSON.stringify(await getTimeline(ctx, id, { limit: 10 }))).not.toContain("Vertrouwelijk");
      // Rechtstreeks op de tenantclient, zonder filter: hier houdt RLS het tegen.
      expect(await ctx.db.activity.findUnique({ where: { id: activityId } })).toBeNull();
      const viaLead = await ctx.db.lead.findUnique({ where: { id }, include: { activities: true } });
      expect(viaLead?.activities).toHaveLength(1);
      expect(await ctx.db.activity.updateMany({ where: { id: activityId }, data: { body: "x" } })).toEqual({
        count: 0,
      });
    }
    await expect(createActivity(editor, note(id))).rejects.toThrow(/rechten/);
    await expect(
      editor.db.activity.create({
        data: { organizationId: owner.organization.id, leadId: id, type: "NOTE", visibility: "OWNERS" },
      }),
    ).rejects.toThrow(/row-level security/);
    await expect(deleteActivity(editor, { activityId })).rejects.toThrow(/bestaat niet/);
  });

  it("24-uursregel: eigen momenten een dag lang, andermans nooit, de eigenaar altijd", async () => {
    const { id } = await createLead(owner, input());
    const change = (activityId: string) => ({ activityId, body: "Nieuw", occurredAt: new Date() });
    const own = await createActivity(editor, call(id));
    const others = await createActivity(owner, call(id));
    await updateActivity(editor, change(own.id));
    await expect(updateActivity(editor, change(others.id))).rejects.toThrow(/24 uur/);
    await owner.db.activity.update({
      where: { id: own.id },
      data: { createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000 - 1000) },
    });
    await expect(updateActivity(editor, change(own.id))).rejects.toThrow(/24 uur/);
    await expect(deleteActivity(editor, { activityId: own.id })).rejects.toThrow(/24 uur/);
    await updateActivity(owner, change(own.id));
  });

  it("systeemregels zijn voor niemand te wijzigen of verwijderen", async () => {
    const { id } = await createLead(owner, input());
    const system = await owner.db.activity.findFirstOrThrow({ where: { leadId: id, type: "SYSTEM" } });
    await expect(deleteActivity(owner, { activityId: system.id })).rejects.toThrow();
  });

  it("zet de tekst van een notitie niet in de auditlog", async () => {
    const { id } = await createLead(owner, input());
    const activity = await createActivity(owner, note(id));
    await updateActivity(owner, { activityId: activity.id, body: "Nog geheimer", occurredAt: new Date() });
    const log = JSON.stringify(await auditOf(activity.id));
    expect(log).toContain("activity.updated");
    expect(log).not.toMatch(/Vertrouwelijk|geheimer/);
  });
});

describe("listLeads", () => {
  it("zoekt, filtert, sorteert en pagineert", async () => {
    const { ctx } = await createOrganization();
    const colleague = await createMemberContext(ctx, "editor");
    for (let i = 1; i <= 52; i++) {
      await createLead(ctx, input({ firstName: `Bulk${String(i).padStart(2, "0")}`, source: "EVENT" }));
    }
    const jan = await createLead(
      colleague,
      input({ firstName: "Jan", lastName: "de Vries", company: "Bakkerij Noord", tags: ["Warm"], source: "REFERRAL" }),
    );
    const gone = await createLead(ctx, input({ firstName: "Weg", source: "EVENT" }));
    await softDeleteLead(ctx, { leadId: gone.id });
    const tag = await ctx.db.tag.findFirstOrThrow();
    const search = async (query: string) => listLeads(ctx, await loadLeadFilters(new URLSearchParams(query)));
    const ids = async (query: string) => (await search(query)).leads.map((lead) => lead.id);

    expect(await search("")).toMatchObject({ total: 53, page: 1, pageCount: 2 });
    expect((await search("pagina=2")).leads).toHaveLength(3);
    expect(await search("pagina=999")).toMatchObject({ page: 2 });
    expect(await search("pagina=-5&sorteer=onzin")).toMatchObject({ page: 1 });
    for (const query of ["zoek=jan de vries", "zoek=noord vries", `tag=${tag.id}`, "bron=REFERRAL"]) {
      expect(await ids(query), query).toEqual([jan.id]);
    }
    expect(await ids(`eigenaar=${colleague.actor.userId}`)).toEqual([jan.id]);
    expect(await search("zoek=weg")).toMatchObject({ total: 0, page: 1, leads: [] });
    expect((await search("sorteer=naam&richting=op&bron=EVENT")).leads[0].firstName).toBe("Bulk01");
    expect((await search("sorteer=bedrijf&richting=op")).leads[0].company).toBe("Bakkerij Noord");
    const all = [...(await ids("")), ...(await ids("pagina=2"))];
    expect(new Set(all).size).toBe(53);
  });
});

describe("leads overdragen", () => {
  it("bij verwijderen gaan alle leads mee, ook verwijderde", async () => {
    const { ctx } = await createOrganization();
    const leaving = await createMemberContext(ctx, "editor");
    const active = await createLead(leaving, input());
    const deleted = await createLead(leaving, input());
    await softDeleteLead(ctx, { leadId: deleted.id });
    const { id: memberId } = await ctx.db.member.findFirstOrThrow({ where: { userId: leaving.actor.userId } });

    await expect(removeMember(ctx, { memberId })).rejects.toMatchObject(
      fieldErrors({ transferToUserId: expect.any(String) }),
    );
    await expect(removeMember(ctx, { memberId, transferToUserId: leaving.actor.userId })).rejects.toThrow();
    await expect(removeMember(ctx, { memberId, transferToUserId: owner.actor.userId })).rejects.toThrow();
    await removeMember(ctx, { memberId, transferToUserId: ctx.actor.userId });

    expect(await ctx.db.member.count({ where: { id: memberId } })).toBe(0);
    const leads = await ctx.db.lead.findMany({ where: { deletedAt: undefined } });
    expect(leads.map((lead) => lead.ownerId)).toEqual([ctx.actor.userId, ctx.actor.userId]);
    expect((await getTimeline(ctx, active.id, { limit: 5 })).items[0].system).toMatchObject({ event: "owner_changed" });
    expect(await basePrisma().user.count({ where: { id: leaving.actor.userId } })).toBe(1);
  });

  it("wie alleen-lezen wordt, draagt zijn leads over", async () => {
    const { ctx } = await createOrganization();
    const colleague = await createMemberContext(ctx, "editor");
    const { id: leadId } = await createLead(colleague, input());
    const { id: memberId } = await ctx.db.member.findFirstOrThrow({ where: { userId: colleague.actor.userId } });
    await expect(updateMemberRole(ctx, { memberId, role: "viewer" })).rejects.toThrow(/nog leads of taken/);
    await updateMemberRole(ctx, { memberId, role: "viewer", transferToUserId: ctx.actor.userId });
    expect((await getLead(ctx, leadId))?.ownerId).toBe(ctx.actor.userId);
  });
});
