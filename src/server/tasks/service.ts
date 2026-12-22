import "server-only";
import type { CreateTaskInput, UpdateTaskInput } from "@/lib/schemas/task";
import { AppError, MESSAGES } from "@/server/context/errors";
import type { OrgContext } from "@/server/context/org-context";
import type { TenantDb } from "@/server/db/tenant-client";
import { requireAssignableMember } from "@/server/leads/service";
import { diff, type RecordFn } from "@/server/recorder";
import { fromDbDate, fromDbTime, toDbDate, toDbTime, visibleTasks } from "./due";

const TASK_NOT_FOUND = "Deze taak bestaat niet (meer).";

async function requireLead(tx: TenantDb, leadId: string) {
  const lead = await tx.lead.findUnique({ where: { id: leadId }, select: { id: true } });
  if (!lead) throw new AppError(MESSAGES.invalidInput, { leadId: "Deze lead bestaat niet (meer)" });
}

async function findTask(tx: TenantDb, taskId: string) {
  const task = await tx.task.findFirst({ where: { AND: [{ id: taskId }, visibleTasks] } });
  if (!task) throw new AppError(TASK_NOT_FOUND);
  return task;
}

export async function createTask(ctx: OrgContext, input: CreateTaskInput): Promise<{ id: string }> {
  return ctx.transaction(async (tx, record) => {
    const assignee = await requireAssignableMember(tx, input.assigneeId ?? ctx.actor.userId, "assigneeId");
    if (input.leadId) await requireLead(tx, input.leadId);
    const task = await tx.task.create({
      data: {
        organizationId: ctx.organization.id,
        title: input.title,
        notes: input.notes ?? null,
        dueDate: toDbDate(input.dueDate),
        dueTime: input.dueTime ? toDbTime(input.dueTime) : null,
        assigneeId: assignee.userId,
        leadId: input.leadId ?? null,
        createdById: ctx.actor.userId,
      },
      select: { id: true },
    });
    await record({
      action: "task.created",
      entityType: "Task",
      entityId: task.id,
      changes: diff({}, { ...input, assigneeId: assignee.userId }),
      event: { leadId: input.leadId ?? null, assigneeId: assignee.userId },
    });
    return task;
  });
}

export async function updateTask(ctx: OrgContext, { taskId, ...input }: UpdateTaskInput): Promise<void> {
  await ctx.transaction(async (tx, record) => {
    const before = await findTask(tx, taskId);
    const changes = diff(
      { ...before, dueDate: fromDbDate(before.dueDate), dueTime: fromDbTime(before.dueTime) },
      input,
    );
    if (changes.assigneeId && input.assigneeId) await requireAssignableMember(tx, input.assigneeId, "assigneeId");
    if (changes.leadId && input.leadId) await requireLead(tx, input.leadId);
    if (Object.keys(changes).length === 0) return;
    const { dueDate, dueTime, ...rest } = input;
    await tx.task.update({
      where: { id: taskId },
      data: {
        ...rest,
        ...(dueDate ? { dueDate: toDbDate(dueDate) } : {}),
        ...(dueTime === undefined ? {} : { dueTime: dueTime && toDbTime(dueTime) }),
      },
    });
    await record({
      action: "task.updated",
      entityType: "Task",
      entityId: taskId,
      changes,
      event: { fields: Object.keys(changes) },
    });
  });
}

/** Afvinken of heropenen. Van twee gelijktijdige klikken telt er één; de tweede verandert niets. */
export async function setTaskCompleted(ctx: OrgContext, taskId: string, isCompleted: boolean): Promise<void> {
  await ctx.transaction(async (tx, record) => {
    const task = await findTask(tx, taskId);
    const { count } = await tx.task.updateMany({
      where: { id: taskId, completedAt: isCompleted ? null : { not: null } },
      data: isCompleted
        ? { completedAt: new Date(), completedById: ctx.actor.userId }
        : { completedAt: null, completedById: null },
    });
    if (count === 0) return;
    await record({
      action: isCompleted ? "task.completed" : "task.reopened",
      entityType: "Task",
      entityId: taskId,
      event: { leadId: task.leadId, assigneeId: task.assigneeId },
    });
  });
}

export async function deleteTask(ctx: OrgContext, { taskId }: { taskId: string }): Promise<void> {
  await ctx.transaction(async (tx, record) => {
    const task = await findTask(tx, taskId);
    await tx.task.delete({ where: { id: taskId } });
    await record({
      action: "task.deleted",
      entityType: "Task",
      entityId: taskId,
      changes: { title: [task.title, null], leadId: [task.leadId, null] },
      event: { leadId: task.leadId },
    });
  });
}

/**
 * Draagt alle taken van een lid over, ook afgeronde: de FK naar het lidmaatschap houdt het verwijderen van
 * het lid anders tegen. Wie een taak heeft afgerond blijft bewaard in completedById.
 */
export async function transferTasks(tx: TenantDb, record: RecordFn, fromUserId: string, toUserId: string) {
  const to = await requireAssignableMember(tx, toUserId, "transferToUserId");
  const tasks = await tx.task.findMany({ where: { assigneeId: fromUserId }, select: { id: true } });
  await tx.task.updateMany({ where: { assigneeId: fromUserId }, data: { assigneeId: to.userId } });
  await record(
    ...tasks.map(({ id }) => ({
      action: "task.updated",
      entityType: "Task" as const,
      entityId: id,
      changes: { assigneeId: [fromUserId, to.userId] as [string, string] },
      event: { fields: ["assigneeId"] },
    })),
  );
}
