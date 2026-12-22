import "server-only";
import { columnLimit, CLOSED_DAYS, type BoardColumn } from "@/lib/board";
import { daysBetween, today } from "@/lib/dates";
import type { LeadFilters } from "@/lib/lead-filters";
import { leadName } from "@/lib/leads";
import type { OrgContext } from "@/server/context/org-context";
import { leadWhere, nextTaskSelect, toNextTask } from "@/server/leads/queries";

export function listStages(ctx: OrgContext) {
  return ctx.db.pipelineStage.findMany({
    where: { archivedAt: null, pipeline: { isDefault: true } },
    orderBy: { order: "asc" },
    select: { id: true, name: true, color: true, type: true },
  });
}

/** Het kanbanbord: per fase de eerste kaarten en het totaal. Alleen de filters die boven het bord staan gelden. */
export async function getBoard(ctx: OrgContext, filters: LeadFilters, limits: Record<string, number>) {
  const { timezone } = ctx.organization;
  const date = today(timezone);
  const filter = leadWhere({ ...filters, fase: [], stap: null, binnengekomen: null, gewonnen: null }, timezone);
  const closedSince = new Date(Date.now() - CLOSED_DAYS * 86_400_000);

  const columns = (await listStages(ctx)).map(async (stage): Promise<BoardColumn> => {
    const where = {
      ...filter,
      stageId: stage.id,
      ...(stage.type === "OPEN" ? {} : { stageChangedAt: { gte: closedSince } }),
    };
    const limit = columnLimit(limits, stage.id);
    const rows = await ctx.db.lead.findMany({
      where,
      orderBy: [{ position: "asc" }, { id: "asc" }],
      take: limit + 1,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        company: true,
        email: true,
        source: true,
        stageChangedAt: true,
        owner: { select: { user: { select: { name: true } } } },
        tasks: nextTaskSelect,
      },
    });
    return {
      ...stage,
      total: rows.length > limit ? await ctx.db.lead.count({ where }) : rows.length,
      leads: rows.slice(0, limit).map((lead) => ({
        id: lead.id,
        name: leadName(lead),
        company: lead.company,
        ownerName: lead.owner.user.name,
        source: lead.source,
        daysInStage: daysBetween(today(timezone, lead.stageChangedAt), date),
        nextTask: toNextTask(lead.tasks),
      })),
    };
  });
  return { today: date, columns: await Promise.all(columns) };
}
