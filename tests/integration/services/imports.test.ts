import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { RawImportRow } from "@/lib/import/rows";
import type { StartImportInput } from "@/lib/schemas/import";
import type { OrgContext } from "@/server/context/org-context";
import { findExistingEmails, importBatch, startImport } from "@/server/imports/service";
import { createLead, softDeleteLead } from "@/server/leads/service";
import { getTimeline } from "@/server/activities/queries";
import { createMemberContext, createOrganization } from "../../helpers/factories";

let ctx: OrgContext;
let other: OrgContext;
let stages: Record<string, string>;

const stagesOf = async (context: OrgContext) =>
  Object.fromEntries((await context.db.pipelineStage.findMany()).map((stage) => [stage.name, stage.id]));

beforeAll(async () => {
  ({ ctx: other } = await createOrganization());
});
beforeEach(async () => {
  ({ ctx } = await createOrganization());
  stages = await stagesOf(ctx);
});

const defaults = (values: Partial<StartImportInput["defaults"]> = {}) => ({
  source: "EVENT" as const,
  sourceDetail: null,
  stageId: stages.Benaderd,
  ownerId: ctx.actor.userId,
  tags: ["import-2026-12-22"],
  ...values,
});
const start = async (totalRows: number, values?: Partial<StartImportInput["defaults"]>, by = ctx) =>
  (
    await startImport(by, {
      fileName: "leads.csv",
      totalRows,
      mapping: [{ column: "Voornaam", field: "firstName" }],
      defaults: defaults(values),
    })
  ).jobId;
const people = (names: string): RawImportRow[] =>
  [...names].map((name) => ({ values: { firstName: name, email: `${name}@x.test` } }));
const jobOf = (id: string) => ctx.db.importJob.findUniqueOrThrow({ where: { id } });
const onBoard = async (stageId = stages.Benaderd) =>
  (await ctx.db.lead.findMany({ where: { stageId }, orderBy: { position: "asc" } })).map((l) => l.firstName).join("");

describe("importBatch", () => {
  it("maakt complete leads met tijdlijn, fase-event, audit en outbox, en rondt af", async () => {
    const jobId = await start(3, { source: "OTHER", sourceDetail: "Beurs" });
    const result = await importBatch(ctx, {
      jobId,
      offset: 0,
      rows: [
        {
          values: {
            firstName: "Zoë",
            email: "Zoe@X.test",
            phone: "0612345678",
            website: "x.nl",
            receivedAt: "21-01-2026",
          },
        },
        { values: { firstName: "Fout", email: "fout" } },
        { values: { email: "zoe@x.test" } },
      ],
    });
    expect(result).toEqual({
      counts: { created: 1, skipped: 1, failed: 1 },
      isDone: true,
      errors: [{ index: 1, errors: { email: "Vul een geldig e-mailadres in" } }],
    });
    expect(await jobOf(jobId)).toMatchObject({
      status: "COMPLETED",
      finishedAt: expect.any(Date),
      createdById: ctx.actor.userId,
      fileName: "leads.csv",
      totalRows: 3,
      createdCount: 1,
      skippedCount: 1,
      errorCount: 1,
      errorRows: [],
    });

    const lead = await ctx.db.lead.findFirstOrThrow({
      include: { tags: { include: { tag: true } }, stageEvents: true },
    });
    expect(lead).toMatchObject({
      firstName: "Zoë",
      email: "Zoe@X.test",
      emailNormalized: "zoe@x.test",
      phone: "06 12345678",
      phoneE164: "+31612345678",
      website: "https://x.nl",
      source: "OTHER",
      sourceDetail: "Beurs",
      stageId: stages.Benaderd,
      ownerId: ctx.actor.userId,
      importJobId: jobId,
      createdById: ctx.actor.userId,
      receivedAt: new Date("2026-01-20T23:00:00Z"),
      tags: [{ tag: { name: "import-2026-12-22" } }],
      stageEvents: [{ fromStageId: null, toStageId: stages.Benaderd, source: "IMPORT" }],
    });
    const { items } = await getTimeline(ctx, lead.id, { limit: 10 });
    expect(items).toMatchObject([{ system: { event: "lead_imported", importJobId: jobId, fileName: "leads.csv" } }]);

    const audit = await ctx.db.auditLog.findMany({
      where: { entityId: { in: [lead.id, jobId] } },
      orderBy: { id: "asc" },
    });
    expect(audit.map(({ action }) => action).sort()).toEqual(["import.completed", "import.started", "lead.created"]);
    const outbox = await ctx.db.outboxEvent.findMany({ where: { aggregateId: { in: [lead.id, jobId] } } });
    expect(outbox.map(({ type }) => type).sort()).toEqual(["import.completed", "lead.created"]);
    expect(JSON.stringify(outbox)).not.toMatch(/zoe|leads\.csv/i);
  });

  it("slaat bestaande leads over zonder iets te wijzigen, ook uit een eerdere batch", async () => {
    const { id } = await createLead(ctx, { firstName: "Origineel", email: "a@x.test", source: "LINKEDIN" });
    const before = await ctx.db.lead.findUniqueOrThrow({ where: { id } });
    const jobId = await start(4);
    expect(await importBatch(ctx, { jobId, offset: 0, rows: people("ab") })).toMatchObject({
      counts: { created: 1, skipped: 1, failed: 0 },
      isDone: false,
    });
    expect(await importBatch(ctx, { jobId, offset: 2, rows: people("bc") })).toMatchObject({
      counts: { created: 2, skipped: 2, failed: 0 },
      isDone: true,
    });
    expect(await ctx.db.lead.findUniqueOrThrow({ where: { id } })).toEqual(before);
    expect(await ctx.db.activity.count({ where: { leadId: id } })).toBe(1);
  });

  it("een verwijderde lead telt niet als dubbel", async () => {
    const { id } = await createLead(ctx, { firstName: "Weg", email: "a@x.test", source: "LINKEDIN" });
    await softDeleteLead(ctx, { leadId: id });
    const jobId = await start(1);
    expect(await importBatch(ctx, { jobId, offset: 0, rows: people("a") })).toMatchObject({ counts: { created: 1 } });
  });

  it("zet de leads bovenaan de kolom in de volgorde van het bestand", async () => {
    await createLead(ctx, { firstName: "Z", source: "LINKEDIN", stageId: stages.Benaderd });
    const jobId = await start(6);
    await importBatch(ctx, { jobId, offset: 0, rows: people("abc") });
    await importBatch(ctx, { jobId, offset: 3, rows: people("def") });
    expect(await onBoard()).toBe("abcdefZ");
  });

  it("dezelfde batch opnieuw of tegelijk sturen telt één keer", async () => {
    const jobId = await start(4);
    const rows: RawImportRow[] = [{ values: { firstName: "A" } }, { values: { company: "B" } }]; // zonder e-mail
    const batch = { jobId, offset: 0, rows };
    const results = await Promise.all([importBatch(ctx, batch), importBatch(ctx, batch), importBatch(ctx, batch)]);
    for (const result of results) expect(result.counts).toEqual({ created: 2, skipped: 0, failed: 0 });
    expect(await importBatch(ctx, batch)).toMatchObject({ counts: { created: 2 }, isDone: false });
    expect(await ctx.db.lead.count()).toBe(2);
  });

  it("weigert een batch die niet aansluit of te veel rijen heeft", async () => {
    const jobId = await start(2);
    await expect(importBatch(ctx, { jobId, offset: 1, rows: people("a") })).rejects.toThrow("niet meer gelijk");
    await expect(importBatch(ctx, { jobId, offset: 0, rows: people("abc") })).rejects.toThrow("niet meer gelijk");
    expect(await ctx.db.lead.count()).toBe(0);
  });

  it("maakt iemand tijdens de import dezelfde lead, dan is die rij dubbel", async () => {
    const jobId = await start(3);
    const transaction = ctx.transaction;
    let attempts = 0;
    // Na de dubbelcontrole en vóór het opslaan verschijnt "b": de unieke index weigert de batch één keer.
    const racing: OrgContext = {
      ...ctx,
      transaction: (fn, options) =>
        transaction((tx, record) => {
          if (attempts++ > 0) return fn(tx, record);
          const lead = new Proxy(tx.lead, {
            get: (target, key) =>
              key === "createManyAndReturn"
                ? async (args: never) => {
                    await createLead(ctx, { firstName: "Eerder", email: "b@x.test", source: "LINKEDIN" });
                    return target.createManyAndReturn(args);
                  }
                : Reflect.get(target, key),
          });
          return fn(new Proxy(tx, { get: (t, key) => (key === "lead" ? lead : Reflect.get(t, key)) }), record);
        }, options),
    };
    expect(await importBatch(racing, { jobId, offset: 0, rows: people("abc") })).toMatchObject({
      counts: { created: 2, skipped: 1, failed: 0 },
      isDone: true,
    });
    expect(attempts).toBe(2);
  });

  it("een batch die blijft mislukken houdt de rest niet tegen en slaat niets half op", async () => {
    const jobId = await start(3);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    let attempts = 0;
    const broken: OrgContext = {
      ...ctx,
      transaction: (fn, options) =>
        ctx.transaction(async (tx, record) => {
          const result = await fn(tx, record);
          if (++attempts <= 3) throw new Error("geheim@x.test");
          return result;
        }, options),
    };
    const result = await importBatch(broken, { jobId, offset: 0, rows: people("ab") });
    expect(result).toMatchObject({ counts: { created: 0, skipped: 0, failed: 2 }, isDone: false });
    expect(result.errors.map(({ index }) => index)).toEqual([0, 1]);
    expect(log.mock.calls.flat().join()).not.toContain("geheim");
    log.mockRestore();
    expect(await ctx.db.lead.count()).toBe(0);
    expect(await importBatch(ctx, { jobId, offset: 2, rows: people("c") })).toMatchObject({
      counts: { created: 1, failed: 2 },
      isDone: true,
    });
  });
});

describe("grenzen tussen organisaties", () => {
  it("fase, eigenaar en import van een ander worden geweigerd", async () => {
    const foreign = await stagesOf(other);
    await expect(start(1, { stageId: foreign.Benaderd })).rejects.toMatchObject({
      fieldErrors: { stageId: expect.any(String) },
    });
    await expect(start(1, { ownerId: other.actor.userId })).rejects.toMatchObject({
      fieldErrors: { ownerId: expect.any(String) },
    });
    const viewer = await createMemberContext(ctx, "viewer");
    await expect(start(1, { ownerId: viewer.actor.userId })).rejects.toMatchObject({ fieldErrors: {} });
    expect(await ctx.db.importJob.count()).toBe(0);
    expect(await ctx.db.tag.count()).toBe(0);

    const jobId = await start(1);
    await expect(importBatch(other, { jobId, offset: 0, rows: people("a") })).rejects.toThrow("bestaat niet");
    expect(await jobOf(jobId)).toMatchObject({ createdCount: 0, status: "RUNNING" });
  });

  it("dubbelen worden alleen binnen de eigen organisatie gezocht", async () => {
    await createLead(other, { firstName: "Ander", email: "a@x.test", source: "LINKEDIN" });
    await createLead(ctx, { firstName: "Eigen", email: "b@x.test", source: "LINKEDIN" });
    expect([...(await findExistingEmails(ctx.db, ["a@x.test", "B@x.test ", ""]))]).toEqual(["b@x.test"]);
    const jobId = await start(1);
    expect(await importBatch(ctx, { jobId, offset: 0, rows: people("a") })).toMatchObject({ counts: { created: 1 } });
  });
});
