import { randomUUID } from "node:crypto";
import type { OrgContext } from "@/server/context/org-context";
import type { TENANT_MODELS } from "@/server/db/tenant-scope";

/** Elk bedrijfsmodel met organizationId. Een nieuw model hoort hier bij, anders faalt de volledigheidstest. */
export type BusinessModel = Exclude<keyof typeof TENANT_MODELS, "Organization">;

type Data = Record<string, unknown>;

type Entry = {
  /** Geldige gegevens voor een nieuw record, zonder organizationId. */
  create: (ctx: OrgContext) => Promise<Data>;
  /** Een onschuldige wijziging. */
  update: Data;
  /** Tabellen van Better Auth hebben geen RLS; daar bewaakt alleen de tenantclient de grens. */
  rls: boolean;
  /** De app mag alleen lezen en toevoegen; wijzigen en verwijderen weigert de database altijd. */
  appendOnly?: boolean;
  /** Unieke sleutel van een record. Standaard `{ id }`. */
  key?: (row: Data) => Data;
  /** Verwijzingen naar andere bedrijfstabellen: gegevens uit een andere organisatie moeten geweigerd worden. */
  foreignLinks?: (other: OrgContext) => Promise<Data[]>;
};

const anyPipeline = (ctx: OrgContext) => ctx.db.pipeline.findFirstOrThrow({ select: { id: true } });
const anyStage = (ctx: OrgContext) => ctx.db.pipelineStage.findFirstOrThrow({ select: { id: true } });
const anyLostReason = (ctx: OrgContext) => ctx.db.lostReason.findFirstOrThrow({ select: { id: true } });

const leadData = async (ctx: OrgContext) => ({
  firstName: "Extra",
  stageId: (await anyStage(ctx)).id,
  ownerId: ctx.actor.userId,
  source: "OTHER" as const,
  position: "a0",
});
const newLead = async (ctx: OrgContext) =>
  ctx.db.lead.create({ data: { ...(await leadData(ctx)), organizationId: ctx.organization.id }, select: { id: true } });
const importJobData = { fileName: "leads.csv", totalRows: 1, mapping: [], defaults: {} };
const newImportJob = (ctx: OrgContext) =>
  ctx.db.importJob.create({
    data: { ...importJobData, organizationId: ctx.organization.id },
    select: { id: true },
  });
const newTag = (ctx: OrgContext) =>
  ctx.db.tag.create({
    data: { name: randomUUID(), color: "#000000", organizationId: ctx.organization.id },
    select: { id: true },
  });

const logData = { actorType: "SYSTEM" };

export const ISOLATION_REGISTRY: Record<BusinessModel, Entry> = {
  Member: {
    create: async () => {
      const { createUser } = await import("../../helpers/factories");
      return { userId: (await createUser()).id, role: "viewer" };
    },
    update: { role: "editor" },
    rls: false,
  },
  Pipeline: { create: async () => ({ name: "Extra" }), update: { name: "Gewijzigd" }, rls: true },
  PipelineStage: {
    create: async (ctx) => ({
      pipelineId: (await anyPipeline(ctx)).id,
      name: "Extra",
      color: "#000000",
      order: 99,
      type: "OPEN",
    }),
    update: { name: "Gewijzigd" },
    rls: true,
    foreignLinks: async (other) => [{ pipelineId: (await anyPipeline(other)).id }],
  },
  LostReason: { create: async () => ({ label: "Extra", order: 99 }), update: { label: "Gewijzigd" }, rls: true },
  Lead: {
    create: leadData,
    update: { firstName: "Gewijzigd" },
    rls: true,
    foreignLinks: async (other) => [
      { stageId: (await anyStage(other)).id },
      { ownerId: other.actor.userId },
      { lostReasonId: (await anyLostReason(other)).id },
      { importJobId: (await newImportJob(other)).id },
    ],
  },
  Tag: { create: async () => ({ name: randomUUID(), color: "#000000" }), update: { color: "#ffffff" }, rls: true },
  LeadTag: {
    create: async (ctx) => ({ leadId: (await newLead(ctx)).id, tagId: (await newTag(ctx)).id }),
    update: { createdAt: new Date(0) },
    rls: true,
    key: ({ leadId, tagId }) => ({ leadId_tagId: { leadId, tagId } }),
    foreignLinks: async (other) => [{ leadId: (await newLead(other)).id }, { tagId: (await newTag(other)).id }],
  },
  LeadStageEvent: {
    create: async (ctx) => ({
      leadId: (await newLead(ctx)).id,
      toStageId: (await anyStage(ctx)).id,
      source: "SYSTEM",
    }),
    update: { source: "API" },
    rls: true,
    appendOnly: true,
    foreignLinks: async (other) => {
      const stageId = (await anyStage(other)).id;
      return [{ leadId: (await newLead(other)).id }, { toStageId: stageId }, { fromStageId: stageId }];
    },
  },
  Activity: {
    create: async (ctx) => ({ leadId: (await newLead(ctx)).id, type: "NOTE", body: "Extra" }),
    update: { body: "Gewijzigd" },
    rls: true,
    foreignLinks: async (other) => [{ leadId: (await newLead(other)).id }],
  },
  Task: {
    create: async (ctx) => ({ title: "Extra", dueDate: new Date("2026-12-22"), assigneeId: ctx.actor.userId }),
    update: { title: "Gewijzigd" },
    rls: true,
    foreignLinks: async (other) => [{ leadId: (await newLead(other)).id }, { assigneeId: other.actor.userId }],
  },
  ImportJob: { create: async () => importJobData, update: { fileName: "gewijzigd.csv" }, rls: true },
  AuditLog: {
    create: async () => ({ ...logData, action: "test", entityType: "Lead", entityId: "x" }),
    update: { action: "vervalst" },
    rls: true,
    appendOnly: true,
  },
  OutboxEvent: {
    create: async () => ({ ...logData, type: "test", aggregateType: "Lead", aggregateId: "x" }),
    update: { type: "vervalst" },
    rls: true,
    appendOnly: true,
  },
};
