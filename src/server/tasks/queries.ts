import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { today } from "@/lib/dates";
import { leadName } from "@/lib/leads";
import { OPEN_TASK_TABS, tabRange, type OpenTaskTab, type TaskItem, type TaskTab } from "@/lib/tasks";
import type { OrgContext } from "@/server/context/org-context";
import { withoutNextStep } from "@/server/leads/queries";
import { fromDbDate, fromDbTime, toDbDate, visibleTasks } from "./due";

const taskSelect = {
  id: true,
  title: true,
  notes: true,
  dueDate: true,
  dueTime: true,
  assigneeId: true,
  completedAt: true,
  assignee: { select: { user: { select: { name: true } } } },
  completedBy: { select: { name: true } },
  lead: { select: { id: true, firstName: true, lastName: true, company: true, email: true } },
} satisfies Prisma.TaskSelect;

function toItem(task: Prisma.TaskGetPayload<{ select: typeof taskSelect }>): TaskItem {
  const { assignee, completedBy, lead, dueDate, dueTime, ...rest } = task;
  return {
    ...rest,
    dueDate: fromDbDate(dueDate),
    dueTime: fromDbTime(dueTime),
    assigneeName: assignee.user.name,
    completedByName: completedBy?.name ?? null,
    lead: lead && { id: lead.id, name: leadName(lead), company: lead.company },
  };
}

/** Eerst op datum, dan taken met een tijd, dan zonder tijd. */
const byDue = [
  { dueDate: "asc" },
  { dueTime: { sort: "asc", nulls: "last" } },
  { id: "asc" },
] satisfies Prisma.TaskOrderByWithRelationInput[];

function openWhere(tab: OpenTaskTab, date: string): Prisma.TaskWhereInput {
  const { from, to } = tabRange(tab, date);
  return {
    completedAt: null,
    dueDate: { ...(from ? { gte: toDbDate(from) } : {}), ...(to ? { lte: toDbDate(to) } : {}) },
  };
}

/** Eén tabblad van de takenpagina, met de aantallen van alle open tabbladen. */
export async function listTasks(ctx: OrgContext, options: { tab: TaskTab; onlyMine: boolean; limit: number }) {
  const date = today(ctx.organization.timezone);
  const mine = options.onlyMine ? { assigneeId: ctx.actor.userId } : {};
  const scoped = (where: Prisma.TaskWhereInput) => ({ AND: [visibleTasks, mine, where] });

  const [rows, leadsWithoutNextStep, ...counts] = await Promise.all([
    ctx.db.task.findMany({
      where: scoped(options.tab === "afgerond" ? { completedAt: { not: null } } : openWhere(options.tab, date)),
      orderBy: options.tab === "afgerond" ? [{ completedAt: "desc" }, { id: "desc" }] : byDue,
      take: options.limit + 1,
      select: taskSelect,
    }),
    ctx.db.lead.count({ where: { ...withoutNextStep, ...(options.onlyMine ? { ownerId: ctx.actor.userId } : {}) } }),
    ...OPEN_TASK_TABS.map((tab) => ctx.db.task.count({ where: scoped(openWhere(tab, date)) })),
  ]);
  return {
    today: date,
    tasks: rows.slice(0, options.limit).map(toItem),
    hasMore: rows.length > options.limit,
    leadsWithoutNextStep,
    counts: Object.fromEntries(OPEN_TASK_TABS.map((tab, index) => [tab, counts[index]])) as Record<OpenTaskTab, number>,
  };
}

/** Voor het dashboard: de taken van iedereen die vandaag of eerder af moeten zijn. */
export async function getTaskSummary(ctx: OrgContext, limit: number) {
  const date = today(ctx.organization.timezone);
  const scoped = (tab: OpenTaskTab) => ({ AND: [visibleTasks, openWhere(tab, date)] });
  const [dueToday, overdue, overdueTasks] = await Promise.all([
    ctx.db.task.count({ where: scoped("vandaag") }),
    ctx.db.task.count({ where: scoped("achterstallig") }),
    ctx.db.task.findMany({ where: scoped("achterstallig"), orderBy: byDue, take: limit, select: taskSelect }),
  ]);
  return { dueToday, overdue, overdueTasks: overdueTasks.map(toItem) };
}

/** Voor het profiel: alle openstaande taken van een lead. */
export async function listLeadTasks(ctx: OrgContext, leadId: string) {
  const tasks = await ctx.db.task.findMany({
    where: { leadId, completedAt: null },
    orderBy: byDue,
    select: taskSelect,
  });
  return { today: today(ctx.organization.timezone), tasks: tasks.map(toItem) };
}

/** Badge in de zijbalk: mijn taken van vandaag plus achterstallige. */
export function countDueTasks(ctx: OrgContext): Promise<number> {
  return ctx.db.task.count({
    where: {
      AND: [visibleTasks],
      assigneeId: ctx.actor.userId,
      completedAt: null,
      dueDate: { lte: toDbDate(today(ctx.organization.timezone)) },
    },
  });
}
