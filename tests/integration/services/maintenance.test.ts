import { execFileSync } from "node:child_process";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/server/auth/session";
import { parseCsv } from "@/lib/import/csv";
import { suggestMapping } from "@/lib/import/columns";
import { loadLeadFilters } from "@/lib/lead-filters";
import type { OrgContext } from "@/server/context/org-context";
import { basePrisma } from "@/server/db/client";
import { setTenant } from "@/server/db/tenant-client";
import { createActivity } from "@/server/activities/service";
import { bulkDeleteLeads, bulkRestoreLeads, bulkUpdateLeads } from "@/server/leads/bulk";
import { listLeadIds, listTrash } from "@/server/leads/queries";
import { createLead, softDeleteLead } from "@/server/leads/service";
import { setOrganizationArchived } from "@/server/organizations/service";
import { runDailyCleanup } from "@/server/system/cleanup";
import { createTask } from "@/server/tasks/service";
import { createMemberContext, createOrganization } from "../../helpers/factories";

const session = vi.hoisted(() => ({ user: null as SessionUser | null }));
vi.mock("@/server/auth/session", () => ({
  getSessionUser: async () => session.user,
  requireUser: async () => session.user,
}));

const DAY = 24 * 60 * 60 * 1000;
const newEmail = () => `${crypto.randomUUID()}@example.test`;

let ctx: OrgContext;
let owner: SessionUser;
beforeEach(async () => {
  ({ ctx, owner } = await createOrganization());
});

const stageId = async (name: string) => (await ctx.db.pipelineStage.findFirstOrThrow({ where: { name } })).id;
const addLeads = async (count: number) => {
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    ids.push((await createLead(ctx, { firstName: `Lead ${i}`, email: newEmail(), source: "LINKEDIN" })).id);
  }
  return ids;
};
const deleteDaysAgo = async (leadId: string, days: number) => {
  await softDeleteLead(ctx, { leadId });
  const deletedAt = new Date(Date.now() - days * DAY);
  await ctx.db.lead.update({ where: { id: leadId, deletedAt: { not: null } }, data: { deletedAt } });
};

describe("bulkacties", () => {
  it("wijzigt de fase met bron BULK, tijdlijn en verliesreden", async () => {
    const leadIds = await addLeads(3);
    const lost = await stageId("Verloren");
    const reason = await ctx.db.lostReason.findFirstOrThrow();
    const change = { type: "stage" as const, stageId: lost, lostReasonId: reason.id, lostReasonText: "te duur" };
    expect(await bulkUpdateLeads(ctx, { leadIds, change })).toEqual({ done: 3, failed: 0 });
    const leads = await ctx.db.lead.findMany({
      where: { id: { in: leadIds } },
      include: { stageEvents: { orderBy: { id: "asc" } }, activities: true },
    });
    expect(new Set(leads.map((lead) => lead.position)).size).toBe(3);
    for (const lead of leads) {
      expect(lead).toMatchObject({ stageId: lost, lostReasonId: reason.id, lostReasonText: "te duur" });
      expect(lead.stageEvents.map((event) => event.source)).toEqual(["USER", "BULK"]);
      expect(lead.activities).toHaveLength(2);
    }
  });

  it("wijzigt de eigenaar en voegt tags toe of haalt ze weg zonder de andere tags te raken", async () => {
    const editor = await createMemberContext(ctx, "editor");
    const viewer = await createMemberContext(ctx, "viewer");
    const [first, second] = await addLeads(2);
    await bulkUpdateLeads(ctx, { leadIds: [first], change: { type: "addTag", tag: "Warm" } });
    const leadIds = [first, second];
    await bulkUpdateLeads(editor, { leadIds, change: { type: "addTag", tag: "Beurs" } });
    await bulkUpdateLeads(editor, { leadIds, change: { type: "addTag", tag: "beurs" } });
    const tagsOf = async (id: string) =>
      (await ctx.db.leadTag.findMany({ where: { leadId: id }, include: { tag: true } }))
        .map(({ tag }) => tag.name)
        .sort();
    expect(await tagsOf(first)).toEqual(["Beurs", "Warm"]);
    expect(await tagsOf(second)).toEqual(["Beurs"]);
    await bulkUpdateLeads(editor, { leadIds, change: { type: "removeTag", tag: "BEURS" } });
    expect(await tagsOf(first)).toEqual(["Warm"]);
    expect(await tagsOf(second)).toEqual([]);

    const toOwner = (ownerId: string) => bulkUpdateLeads(ctx, { leadIds, change: { type: "owner", ownerId } });
    expect(await toOwner(editor.actor.userId)).toEqual({ done: 2, failed: 0 });
    expect(await ctx.db.lead.count({ where: { ownerId: editor.actor.userId } })).toBe(2);
    expect(await toOwner(viewer.actor.userId)).toMatchObject({ done: 0, failed: 2, reason: expect.any(String) });
  });

  it("gaat door als één lead net verwijderd is", async () => {
    const leadIds = await addLeads(3);
    await softDeleteLead(ctx, { leadId: leadIds[1] });
    const change = { type: "stage" as const, stageId: await stageId("Benaderd") };
    expect(await bulkUpdateLeads(ctx, { leadIds, change })).toEqual({
      done: 2,
      failed: 1,
      reason: "Deze lead bestaat niet (meer).",
    });
  });

  it("selecteert precies de leads van het filter", async () => {
    const [first] = await addLeads(3);
    const { email } = await ctx.db.lead.findUniqueOrThrow({ where: { id: first } });
    const filters = await loadLeadFilters(new URLSearchParams({ zoek: email!, pagina: "9" }));
    expect(await listLeadIds(ctx, filters)).toEqual([first]);
  });
});

describe("prullenbak", () => {
  it("toont verwijderde leads met wie en wanneer, en herstelt ze", async () => {
    const leadIds = await addLeads(2);
    expect(await bulkDeleteLeads(ctx, { leadIds })).toEqual({ done: 2, failed: 0 });
    const trash = await listTrash(ctx, 5);
    expect(trash).toMatchObject({ total: 2, page: 1 });
    expect(trash.leads[0]).toMatchObject({ deletedBy: owner.name });
    expect(trash.leads[0].purgeAt.getTime() - trash.leads[0].deletedAt.getTime()).toBe(30 * DAY);
    expect(await bulkRestoreLeads(ctx, { leadIds })).toEqual({ done: 2, failed: 0 });
    expect((await listTrash(ctx, 1)).total).toBe(0);
    expect(await ctx.db.lead.count()).toBe(2);
  });

  it("meldt een e-mailadres dat intussen opnieuw in gebruik is en herstelt de rest", async () => {
    const [first, second] = await addLeads(2);
    const { email } = await ctx.db.lead.findUniqueOrThrow({ where: { id: first } });
    await bulkDeleteLeads(ctx, { leadIds: [first, second] });
    await createLead(ctx, { firstName: "Nieuwe", email: email!, source: "OTHER" });
    expect(await bulkRestoreLeads(ctx, { leadIds: [first, second] })).toMatchObject({
      done: 1,
      failed: 1,
      reason: expect.stringContaining("dit e-mailadres"),
    });
  });
});

describe("dagelijkse opschoning", () => {
  it("verwijdert na 30 dagen definitief, met alles eraan, en haalt gegevens uit de auditlog", async () => {
    const other = await createOrganization();
    const [expired, recent, active] = await addLeads(3);
    const { email } = await ctx.db.lead.findUniqueOrThrow({ where: { id: expired } });
    await createActivity(ctx, { leadId: expired, type: "NOTE", body: "Interne notitie", isInternal: true });
    const task = await createTask(ctx, { title: "Bel Jan Geheim", dueDate: "2026-12-22", leadId: expired });
    await bulkUpdateLeads(ctx, { leadIds: [expired], change: { type: "addTag", tag: "Warm" } });
    await deleteDaysAgo(expired, 31);
    await deleteDaysAgo(recent, 29);
    // Een gearchiveerde organisatie wordt ook opgeschoond.
    await setOrganizationArchived(ctx, { archived: true });

    expect(await runDailyCleanup()).toMatchObject({ failed: 0, leads: 1 });

    const left = await ctx.db.lead.findMany({ where: { deletedAt: undefined }, select: { id: true } });
    expect(left.map(({ id }) => id).sort()).toEqual([recent, active].sort());
    for (const model of ["activity", "task", "leadTag", "leadStageEvent"] as const) {
      const delegate = ctx.db[model] as unknown as { count(args: object): Promise<number> };
      expect(await delegate.count({ where: { leadId: expired } }), model).toBe(0);
    }
    const audit = await ctx.db.auditLog.findMany({ where: { entityId: { in: [expired, task.id] } } });
    expect(audit.map((row) => row.action)).toEqual(
      expect.arrayContaining(["lead.created", "task.created", "lead.deleted", "lead.purged"]),
    );
    expect(audit.every((row) => JSON.stringify(row.changes) === "{}")).toBe(true);
    expect(JSON.stringify(await ctx.db.auditLog.findMany())).not.toContain(email);
    expect(audit.find((row) => row.action === "lead.purged")).toMatchObject({ actorType: "SYSTEM", actorId: null });
    // De auditlog van leads die blijven, verandert niet.
    const kept = await ctx.db.auditLog.findFirstOrThrow({ where: { entityId: active, action: "lead.created" } });
    expect(JSON.stringify(kept.changes)).toContain("Lead 2");
    expect(await other.ctx.db.auditLog.count()).toBe(1);

    expect(await runDailyCleanup()).toMatchObject({ failed: 0, leads: 0 });
  });

  it("de databasefuncties raken alleen de ingestelde organisatie", async () => {
    const other = await createOrganization();
    const [expired] = await addLeads(1);
    await deleteDaysAgo(expired, 31);
    const purge = (organizationId: string | null) =>
      basePrisma().$transaction(async (tx) => {
        if (organizationId) await setTenant(tx, { organizationId, role: "owner" });
        return tx.$queryRaw<{ id: string }[]>`SELECT purge_deleted_leads() AS id`;
      });
    expect(await purge(null)).toEqual([]);
    expect(await purge(other.ctx.organization.id)).toEqual([]);
    expect(await purge(ctx.organization.id)).toEqual([{ id: expired }]);
  });

  it("verwijdert alleen outbox-events die lang geleden verzonden zijn", async () => {
    const organizationId = ctx.organization.id;
    const add = (dispatchedAt: Date | null) =>
      ctx.db.outboxEvent.create({
        data: {
          organizationId,
          type: "test",
          aggregateType: "Lead",
          aggregateId: "x",
          actorType: "USER",
          dispatchedAt,
        },
      });
    const [old, recent, waiting] = [
      await add(new Date(Date.now() - 31 * DAY)),
      await add(new Date(Date.now() - DAY)),
      await add(null),
    ];
    expect(await runDailyCleanup()).toMatchObject({ failed: 0, events: 1 });
    const left = await ctx.db.outboxEvent.findMany({ where: { type: "test" } });
    expect(left.map(({ id }) => id).sort()).toEqual([recent.id, waiting.id].sort());
    expect(left.some(({ id }) => id === old.id)).toBe(false);
  });

  it("ruimt verlopen sessies en tellers op en laat geldige staan", async () => {
    const add = (days: number) =>
      basePrisma().session.create({
        data: { userId: owner.id, token: crypto.randomUUID(), expiresAt: new Date(Date.now() + days * DAY) },
      });
    const [expired, valid] = [await add(-1), await add(1)];
    const key = crypto.randomUUID();
    await basePrisma().rateLimit.create({ data: { key, count: 1, lastRequest: Date.now() - DAY } });
    await runDailyCleanup();
    expect(await basePrisma().session.findMany({ where: { userId: owner.id } })).toEqual([valid]);
    expect(await basePrisma().session.findUnique({ where: { id: expired.id } })).toBeNull();
    expect(await basePrisma().rateLimit.findUnique({ where: { key } })).toBeNull();
  });

  it("draait als los script met alleen DATABASE_URL", () => {
    const { DATABASE_URL, PATH, SystemRoot } = process.env;
    const output = execFileSync(
      process.execPath,
      ["node_modules/tsx/dist/cli.mjs", "--conditions=react-server", "scripts/jobs/daily-cleanup.ts"],
      {
        // Lege waarden, want anders vult dotenv ze aan uit .env.
        env: { DATABASE_URL, PATH, SystemRoot, BETTER_AUTH_SECRET: "", BETTER_AUTH_URL: "", NODE_ENV: "test" },
        encoding: "utf8",
      },
    );
    expect(output).toMatch(/Opschoning: \d+ organisaties/);
  });
});

describe("export", () => {
  async function download(user: SessionUser, query = "") {
    const { GET } = await import("@/app/(app)/o/[orgSlug]/leads/export/route");
    const { NextRequest } = await import("next/server");
    session.user = user;
    const slug = ctx.organization.slug;
    return GET(new NextRequest(`http://localhost/o/${slug}/leads/export${query}`), {
      params: Promise.resolve({ orgSlug: slug }),
    });
  }

  it("bevat precies de gefilterde leads, zonder formules, en is weer te importeren", async () => {
    await createLead(ctx, {
      firstName: "=HYPERLINK(1)",
      company: "Zoë & Co; BV",
      phone: "+31 6 12345678",
      notes: 'Regel 1\nRegel "2"',
      source: "OTHER",
      sourceDetail: "Krant",
      tags: ["Warm", "Beurs"],
    });
    await createLead(ctx, { firstName: "Ander", source: "LINKEDIN" });
    const removed = await createLead(ctx, { firstName: "Weg", source: "OTHER" });
    await softDeleteLead(ctx, { leadId: removed.id });

    const response = await download(owner, "?bron=OTHER");
    expect(response.headers.get("content-disposition")).toMatch(/^attachment; filename="leads-org-.*\.csv"$/);
    const { headers, rows } = parseCsv(await response.text());
    expect(rows).toHaveLength(1);
    const value = (header: string) => rows[0].cells[headers.indexOf(header)];
    expect(value("Voornaam")).toBe("'=HYPERLINK(1)");
    expect(value("Bedrijf")).toBe("Zoë & Co; BV");
    expect(value("Telefoon")).toBe("06 12345678");
    expect(value("Notities")).toBe('Regel 1\nRegel "2"');
    expect(value("Bron")).toBe("Anders: Krant");
    expect(value("Tags")).toBe("Beurs, Warm");
    expect(suggestMapping(headers, []).slice(0, 10)).toEqual([
      "firstName",
      "lastName",
      "company",
      "jobTitle",
      "email",
      "phone",
      "linkedinUrl",
      "website",
      "notes",
      "receivedAt",
    ]);
    expect(await ctx.db.auditLog.findFirstOrThrow({ where: { action: "leads.exported" } })).toMatchObject({
      actorId: owner.id,
      changes: { count: [null, 1] },
    });
  });

  it("is alleen voor de eigenaar en kan ook in een gearchiveerde organisatie", async () => {
    // Zet Next.js zelf bij `authInterrupts` in next.config.ts.
    vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");
    for (const role of ["editor", "viewer"] as const) {
      const { actor } = await createMemberContext(ctx, role);
      await expect(download({ ...owner, id: actor.userId, isPlatformAdmin: false })).rejects.toMatchObject({
        digest: expect.stringContaining("403"),
      });
    }
    const outsider = await createOrganization();
    await expect(download(outsider.owner)).rejects.toMatchObject({ digest: expect.stringContaining("404") });
    await setOrganizationArchived(ctx, { archived: true });
    expect((await download(owner)).status).toBe(200);
  });
});

it("archiveren en terughalen staan in de auditlog", async () => {
  await setOrganizationArchived(ctx, { archived: true });
  expect(
    (await basePrisma().organization.findUniqueOrThrow({ where: { id: ctx.organization.id } })).archivedAt,
  ).not.toBeNull();
  await setOrganizationArchived(
    { ...ctx, organization: { ...ctx.organization, archivedAt: new Date() } },
    { archived: false },
  );
  expect(
    (await basePrisma().organization.findUniqueOrThrow({ where: { id: ctx.organization.id } })).archivedAt,
  ).toBeNull();
  const actions = (await ctx.db.auditLog.findMany({ orderBy: { id: "asc" } })).map((row) => row.action);
  expect(actions).toEqual(["organization.created", "organization.archived", "organization.unarchived"]);
});
