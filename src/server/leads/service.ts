import "server-only";
import type { StageEventSource } from "@/generated/prisma/client";
import type { SystemMetadata } from "@/lib/leads";
import { normalizeEmail } from "@/lib/normalize";
import { normalizePhone } from "@/lib/normalize/phone";
import {
  IDENTITY_MESSAGE,
  type ChangeLeadStageInput,
  type CreateLeadInput,
  type UpdateLeadInput,
} from "@/lib/schemas/lead";
import { AppError, isUniqueViolation, MESSAGES } from "@/server/context/errors";
import type { OrgContext } from "@/server/context/org-context";
import type { TenantDb } from "@/server/db/tenant-client";
import { findPosition, findPositions } from "@/server/pipeline/ordering";
import { diff, type RecordFn } from "@/server/recorder";
import { resolveTags } from "@/server/tags/service";

const LEAD_NOT_FOUND = "Deze lead bestaat niet (meer).";
const RETRY = "Iemand anders wijzigde dit net ook. Probeer het opnieuw.";

const fieldError = (field: string, message: string) => new AppError(MESSAGES.invalidInput, { [field]: message });
const duplicateEmail = () => fieldError("email", "Deze lead bestaat al");

/** De eigenaar moet lid zijn en mogen bewerken. De tenant-FK dwingt het lidmaatschap ook af, de rol niet. */
export async function requireAssignableMember(tx: TenantDb, userId: string, field = "ownerId") {
  const member = await tx.member.findFirst({
    where: { userId, role: { in: ["owner", "editor"] } },
    select: { userId: true, user: { select: { name: true } } },
  });
  if (!member) throw fieldError(field, "Kies een lid dat leads mag bewerken");
  return { userId: member.userId, name: member.user.name };
}

async function requireStage(tx: TenantDb, stageId?: string) {
  const stage = await tx.pipelineStage.findFirst({
    where: { ...(stageId ? { id: stageId } : {}), archivedAt: null, pipeline: { isDefault: true } },
    orderBy: { order: "asc" },
    select: { id: true, name: true, type: true },
  });
  if (!stage) throw fieldError("stageId", "Deze fase bestaat niet (meer)");
  return stage;
}

const emailFields = (email: string | null) => ({ email, emailNormalized: email && normalizeEmail(email) });
const phoneFields = (phone: string | null) => (phone ? normalizePhone(phone) : { phone: null, phoneE164: null });

export function findLeadByEmail(ctx: OrgContext, email: string, exceptLeadId?: string) {
  const emailNormalized = normalizeEmail(email);
  if (!emailNormalized) return Promise.resolve(null);
  return ctx.db.lead.findFirst({
    where: { emailNormalized, ...(exceptLeadId ? { id: { not: exceptLeadId } } : {}) },
    select: { id: true, firstName: true, lastName: true, company: true, email: true },
  });
}

/** Een geweigerde unieke index is een dubbel e-mailadres, of (zeldzaam) twee gelijktijdige schrijfacties. */
async function explainConflict(ctx: OrgContext, error: unknown, email?: string | null, exceptLeadId?: string) {
  if (!isUniqueViolation(error)) return error;
  if (email && (await findLeadByEmail(ctx, email, exceptLeadId))) return duplicateEmail();
  return new AppError(RETRY);
}

/** Wat bij een import voor alle rijen gelijk is; de rest verschilt per lead. */
type SharedLeadInput = Pick<CreateLeadInput, "source" | "sourceDetail" | "stageId" | "ownerId" | "tags">;
export type LeadContactInput = Omit<CreateLeadInput, keyof SharedLeadInput>;

/**
 * De enige plek waar leads ontstaan: één uit de dialoog of een batch uit een import. Draait binnen de transactie
 * van de aanroeper. Bovenaan de kolom, in de volgorde van `leads`.
 */
export async function insertLeads(
  ctx: OrgContext,
  tx: TenantDb,
  record: RecordFn,
  leads: LeadContactInput[],
  shared: SharedLeadInput,
  source: StageEventSource,
  importJob?: { id: string; fileName: string },
): Promise<{ id: string }[]> {
  const organizationId = ctx.organization.id;
  const stage = await requireStage(tx, shared.stageId);
  const owner = await requireAssignableMember(tx, shared.ownerId ?? ctx.actor.userId);
  const tags = await resolveTags(tx, organizationId, shared.tags ?? []);
  if (leads.length === 0) return [];
  const positions = await findPositions(tx, stage.id, leads.length, importJob?.id);
  const now = new Date();

  const rows = leads.map((lead) => ({
    firstName: lead.firstName ?? null,
    lastName: lead.lastName ?? null,
    company: lead.company ?? null,
    jobTitle: lead.jobTitle ?? null,
    ...emailFields(lead.email ?? null),
    ...phoneFields(lead.phone ?? null),
    linkedinUrl: lead.linkedinUrl ?? null,
    website: lead.website ?? null,
    source: shared.source,
    sourceDetail: shared.source === "OTHER" ? (shared.sourceDetail ?? null) : null,
    notes: lead.notes ?? null,
    receivedAt: lead.receivedAt ?? now,
    stageId: stage.id,
    ownerId: owner.userId,
  }));
  const inserted = await tx.lead.createManyAndReturn({
    data: rows.map((row, index) => ({
      ...row,
      organizationId,
      position: positions[index],
      stageChangedAt: now,
      importJobId: importJob?.id,
      createdById: ctx.actor.userId,
    })),
    select: { id: true, position: true },
  });
  // De database belooft geen volgorde; de positie is wel uniek binnen deze batch.
  const idAt = new Map(inserted.map(({ id, position }) => [position, id]));
  const created = positions.map((position) => ({ id: idAt.get(position)! }));

  if (tags.length > 0) {
    await tx.leadTag.createMany({
      data: created.flatMap(({ id }) => tags.map((tag) => ({ organizationId, leadId: id, tagId: tag.id }))),
    });
  }
  await tx.leadStageEvent.createMany({
    data: created.map(({ id }) => ({
      organizationId,
      leadId: id,
      toStageId: stage.id,
      source,
      changedById: ctx.actor.userId,
    })),
  });
  const tagNames = tags.length > 0 ? tags.map((tag) => tag.name) : null;
  const metadata: SystemMetadata = importJob
    ? { event: "lead_imported", importJobId: importJob.id, fileName: importJob.fileName }
    : { event: "lead_created", stage: stage.name };
  await record(
    ...created.map(({ id }, index) => ({
      action: "lead.created",
      entityType: "Lead" as const,
      entityId: id,
      changes: diff({}, { ...rows[index], tags: tagNames }),
      timeline: { leadId: id, metadata },
      event: { stageId: stage.id, source },
    })),
  );
  return created;
}

export async function createLead(
  ctx: OrgContext,
  input: CreateLeadInput,
  source: StageEventSource = "USER",
): Promise<{ id: string }> {
  try {
    const [lead] = await ctx.transaction((tx, record) => insertLeads(ctx, tx, record, [input], input, source));
    return lead;
  } catch (error) {
    throw await explainConflict(ctx, error, input.email);
  }
}

/** Voor formulieren: bestaat het e-mailadres al, dan blijft de bestaande lead ongewijzigd. */
export async function upsertLeadByEmail(
  ctx: OrgContext,
  input: CreateLeadInput,
  source: StageEventSource,
): Promise<{ id: string; status: "created" | "existing" }> {
  const find = () => (input.email ? findLeadByEmail(ctx, input.email) : null);
  const existing = await find();
  if (existing) return { id: existing.id, status: "existing" };
  try {
    return { ...(await createLead(ctx, input, source)), status: "created" };
  } catch (error) {
    // Tussen het zoeken en het aanmaken kan een ander verzoek dezelfde lead hebben gemaakt.
    const winner = error instanceof AppError ? await find() : null;
    if (winner) return { id: winner.id, status: "existing" };
    throw error;
  }
}

/** `tags` als functie: een wijziging op wat de lead nu heeft (bulkacties). */
type UpdateLead = Omit<UpdateLeadInput, "tags"> & { tags?: string[] | ((current: string[]) => string[]) };

export async function updateLead(ctx: OrgContext, { leadId, ...input }: UpdateLead): Promise<void> {
  const organizationId = ctx.organization.id;
  try {
    await ctx.transaction(async (tx, record) => {
      const before = await tx.lead.findUnique({
        where: { id: leadId },
        include: {
          owner: { select: { user: { select: { name: true } } } },
          tags: { select: { tag: { select: { id: true, name: true } } } },
        },
      });
      if (!before) throw new AppError(LEAD_NOT_FOUND);

      const { tags, email, phone, ...rest } = input;
      const data = {
        ...rest,
        ...(email === undefined ? {} : emailFields(email)),
        ...(phone === undefined ? {} : phoneFields(phone)),
      };
      if ((data.source ?? before.source) !== "OTHER") data.sourceDetail = null;
      const after = { ...before, ...data };
      if (!after.firstName && !after.company && !after.email) throw fieldError("firstName", IDENTITY_MESSAGE);

      const changes = diff(before, data);
      const newOwner = changes.ownerId ? await requireAssignableMember(tx, after.ownerId) : null;

      if (tags) {
        const current = before.tags.map(({ tag }) => tag);
        const tagNames = typeof tags === "function" ? tags(current.map((tag) => tag.name)) : tags;
        const next = await resolveTags(tx, organizationId, tagNames);
        const removed = current.filter((tag) => !next.some(({ id }) => id === tag.id));
        const added = next.filter((tag) => !current.some(({ id }) => id === tag.id));
        if (removed.length > 0) {
          await tx.leadTag.deleteMany({ where: { leadId, tagId: { in: removed.map((tag) => tag.id) } } });
        }
        if (added.length > 0) {
          await tx.leadTag.createMany({
            data: added.map((tag) => ({ organizationId, leadId, tagId: tag.id })),
            skipDuplicates: true,
          });
        }
        if (removed.length + added.length > 0) {
          changes.tags = [current.map((tag) => tag.name), next.map((tag) => tag.name)];
        }
      }

      const changed = Object.keys(changes);
      if (changed.length === 0) return;
      await tx.lead.update({ where: { id: leadId }, data });
      await record({
        action: "lead.updated",
        entityType: "Lead",
        entityId: leadId,
        changes,
        timeline: newOwner
          ? { leadId, metadata: { event: "owner_changed", from: before.owner.user.name, to: newOwner.name } }
          : undefined,
        event: { fields: changed },
      });
    });
  } catch (error) {
    throw await explainConflict(ctx, error, input.email, leadId);
  }
}

/**
 * De enige manier om een fase te wijzigen: profiel, bord en bulkacties. Met `afterId`/`beforeId`
 * komt de lead op die plek in de kolom, ook als de fase gelijk blijft; anders bovenaan.
 */
export async function changeLeadStage(
  ctx: OrgContext,
  input: ChangeLeadStageInput,
  source: StageEventSource = "USER",
): Promise<{ stageName: string }> {
  return ctx.transaction(async (tx, record) => {
    const lead = await tx.lead.findUnique({
      where: { id: input.leadId },
      select: {
        id: true,
        stageId: true,
        position: true,
        lostReasonId: true,
        lostReasonText: true,
        stage: { select: { name: true } },
      },
    });
    if (!lead) throw new AppError(LEAD_NOT_FOUND);
    const stage = await requireStage(tx, input.stageId);
    // De oude fase in het filter: van twee gelijktijdige wissels gaat er precies één door.
    const unchanged = { id: lead.id, stageId: lead.stageId };
    if (stage.id === lead.stageId) {
      if (!input.afterId && !input.beforeId) return { stageName: stage.name };
      const position = await findPosition(tx, stage.id, input, lead.id);
      const { count } = await tx.lead.updateMany({ where: unchanged, data: { position } });
      if (count === 0) throw new AppError(RETRY);
      // Alleen de volgorde op het bord: geen tijdlijnregel en geen outbox-event.
      await record({
        action: "lead.reordered",
        entityType: "Lead",
        entityId: lead.id,
        changes: diff(lead, { position }),
      });
      return { stageName: stage.name };
    }

    // Een verliesreden hoort alleen bij een verloren lead; bij heropenen vervalt hij.
    const isLost = stage.type === "LOST";
    const reason =
      isLost && input.lostReasonId
        ? await tx.lostReason.findFirst({
            where: { id: input.lostReasonId, archivedAt: null },
            select: { id: true, label: true },
          })
        : null;
    if (isLost && input.lostReasonId && !reason) {
      throw fieldError("lostReasonId", "Deze reden bestaat niet (meer)");
    }
    const lostReasonText = isLost ? (input.lostReasonText ?? null) : null;

    const now = new Date();
    const data = { stageId: stage.id, lostReasonId: reason?.id ?? null, lostReasonText };
    const { count } = await tx.lead.updateMany({
      where: unchanged,
      data: { ...data, stageChangedAt: now, position: await findPosition(tx, stage.id, input, lead.id) },
    });
    if (count === 0) throw new AppError(RETRY);

    await tx.leadStageEvent.create({
      data: {
        organizationId: ctx.organization.id,
        leadId: lead.id,
        fromStageId: lead.stageId,
        toStageId: stage.id,
        source,
        changedAt: now,
        changedById: ctx.actor.userId,
      },
    });
    const lostReason = [reason?.label, lostReasonText].filter(Boolean).join(": ");
    await record({
      action: "lead.stage_changed",
      entityType: "Lead",
      entityId: lead.id,
      changes: diff(lead, data),
      timeline: {
        leadId: lead.id,
        metadata: {
          event: "stage_changed",
          from: lead.stage.name,
          to: stage.name,
          ...(lostReason ? { lostReason } : {}),
        },
      },
      event: { fromStageId: lead.stageId, toStageId: stage.id, source },
    });
    return { stageName: stage.name };
  });
}

export async function softDeleteLead(ctx: OrgContext, { leadId }: { leadId: string }): Promise<void> {
  await ctx.transaction(async (tx, record) => {
    const { count } = await tx.lead.updateMany({
      where: { id: leadId },
      data: { deletedAt: new Date(), deletedById: ctx.actor.userId },
    });
    if (count === 0) throw new AppError(LEAD_NOT_FOUND);
    await record({ action: "lead.deleted", entityType: "Lead", entityId: leadId, event: {} });
  });
}

/** "Ongedaan maken" na het verwijderen, en herstellen uit de prullenbak. */
export async function restoreLead(ctx: OrgContext, { leadId }: { leadId: string }): Promise<void> {
  try {
    await ctx.transaction(async (tx, record) => {
      const { count } = await tx.lead.updateMany({
        where: { id: leadId, deletedAt: { not: null } },
        data: { deletedAt: null, deletedById: null },
      });
      if (count === 0) throw new AppError("Deze lead is niet verwijderd of bestaat niet.");
      await record({ action: "lead.restored", entityType: "Lead", entityId: leadId, event: {} });
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    throw new AppError("Er is inmiddels een andere lead met dit e-mailadres. Herstellen kan daarom niet.");
  }
}

/**
 * Draagt alle leads van een lid over, ook verwijderde: anders houdt de FK naar het lidmaatschap het
 * verwijderen van het lid tegen. Draait binnen de transactie van de aanroeper.
 */
export async function transferLeads(
  tx: TenantDb,
  record: RecordFn,
  from: { userId: string; name: string },
  toUserId: string,
): Promise<number> {
  const to = await requireAssignableMember(tx, toUserId, "transferToUserId");
  if (to.userId === from.userId) throw fieldError("transferToUserId", "Kies iemand anders");
  const leads = await tx.lead.findMany({
    where: { ownerId: from.userId, deletedAt: undefined },
    select: { id: true, deletedAt: true },
  });
  await tx.lead.updateMany({ where: { ownerId: from.userId, deletedAt: undefined }, data: { ownerId: to.userId } });
  await record(
    ...leads.map(({ id, deletedAt }) => ({
      action: "lead.updated",
      entityType: "Lead" as const,
      entityId: id,
      changes: { ownerId: [from.userId, to.userId] as [string, string] },
      timeline: deletedAt
        ? undefined
        : { leadId: id, metadata: { event: "owner_changed" as const, from: from.name, to: to.name } },
      event: { fields: ["ownerId"] },
    })),
  );
  return leads.length;
}

/** Wie wanneer hoeveel leads meenam. De gegevens zelf komen niet in de auditlog. */
export async function recordExport(ctx: OrgContext, count: number): Promise<void> {
  await ctx.transaction((_tx, record) =>
    record({
      action: "leads.exported",
      entityType: "Organization",
      entityId: ctx.organization.id,
      changes: { count: [null, count] },
    }),
  );
}
