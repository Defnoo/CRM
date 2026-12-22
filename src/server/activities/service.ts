import "server-only";
import type { CreateActivityInput, UpdateActivityInput } from "@/lib/schemas/activity";
import { canEditActivity } from "@/server/auth/permissions";
import { AppError, MESSAGES } from "@/server/context/errors";
import type { OrgContext } from "@/server/context/org-context";
import type { TenantDb } from "@/server/db/tenant-client";
import { diff } from "@/server/recorder";

/**
 * "Laatste contact" is het nieuwste contactmoment dat iedereen mag zien. Interne notities tellen niet mee:
 * anders kan een klantmedewerker aan de datum zien dat er een is.
 */
async function refreshLastActivity(tx: TenantDb, leadId: string) {
  const { _max } = await tx.activity.aggregate({
    where: { leadId, type: { not: "SYSTEM" }, visibility: "ALL" },
    _max: { occurredAt: true },
  });
  await tx.lead.update({ where: { id: leadId }, data: { lastActivityAt: _max.occurredAt } });
}

export async function createActivity(ctx: OrgContext, input: CreateActivityInput): Promise<{ id: string }> {
  if (input.isInternal && !ctx.can("internalNote", "create")) throw new AppError(MESSAGES.forbidden);
  return ctx.transaction(async (tx, record) => {
    const lead = await tx.lead.findUnique({ where: { id: input.leadId }, select: { id: true } });
    if (!lead) throw new AppError("Deze lead bestaat niet (meer).");
    const data = {
      type: input.type,
      outcome: input.type === "CALL" ? (input.outcome ?? null) : null,
      visibility: input.isInternal ? ("OWNERS" as const) : ("ALL" as const),
      occurredAt: input.occurredAt ?? new Date(),
    };
    const activity = await tx.activity.create({
      data: {
        ...data,
        organizationId: ctx.organization.id,
        leadId: lead.id,
        body: input.body,
        createdById: ctx.actor.userId,
      },
      select: { id: true },
    });
    await refreshLastActivity(tx, lead.id);
    // De tekst zelf staat bewust niet in de auditlog.
    await record({
      action: "activity.created",
      entityType: "Activity",
      entityId: activity.id,
      changes: diff({}, { leadId: lead.id, ...data }),
      event: { leadId: lead.id, type: input.type },
    });
    return activity;
  });
}

/** Een interne notitie bestaat niet voor wie hem niet mag zien (filter plus RLS). */
async function findEditableActivity(ctx: OrgContext, tx: TenantDb, activityId: string) {
  const activity = await tx.activity.findFirst({
    where: { id: activityId, ...visibleActivities(ctx), lead: { deletedAt: null } },
  });
  if (!activity) throw new AppError("Dit contactmoment bestaat niet (meer).");
  if (!canEditActivity(ctx.actor, activity, new Date())) {
    throw new AppError("Je kunt alleen je eigen contactmomenten wijzigen, tot 24 uur na het toevoegen.");
  }
  return activity;
}

export function visibleActivities(ctx: OrgContext) {
  return ctx.can("internalNote", "read") ? {} : { visibility: "ALL" as const };
}

export async function updateActivity(ctx: OrgContext, input: UpdateActivityInput): Promise<void> {
  await ctx.transaction(async (tx, record) => {
    const before = await findEditableActivity(ctx, tx, input.activityId);
    if (before.type === "NOTE" && !input.body) throw new AppError(MESSAGES.invalidInput, { body: "Typ een notitie" });
    const data = {
      outcome: before.type === "CALL" ? (input.outcome ?? null) : null,
      occurredAt: input.occurredAt,
    };
    await tx.activity.update({ where: { id: before.id }, data: { ...data, body: input.body } });
    await refreshLastActivity(tx, before.leadId);
    await record({
      action: "activity.updated",
      entityType: "Activity",
      entityId: before.id,
      changes: { ...diff(before, data), ...(before.body !== input.body ? { bodyChanged: [false, true] } : {}) },
    });
  });
}

export async function deleteActivity(ctx: OrgContext, { activityId }: { activityId: string }): Promise<void> {
  await ctx.transaction(async (tx, record) => {
    const activity = await findEditableActivity(ctx, tx, activityId);
    await tx.activity.delete({ where: { id: activity.id } });
    await refreshLastActivity(tx, activity.leadId);
    await record({
      action: "activity.deleted",
      entityType: "Activity",
      entityId: activity.id,
      changes: { leadId: [activity.leadId, null], type: [activity.type, null] },
    });
  });
}
