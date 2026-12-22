import "server-only";
import { today } from "@/lib/dates";
import { LEAD_SOURCES, leadName } from "@/lib/leads";
import { periodRange, previousRange, type Period } from "@/lib/periods";
import type { OrgContext } from "@/server/context/org-context";
import { withoutNextStep } from "@/server/leads/queries";
import { listStages } from "@/server/pipeline/queries";
import { getTaskSummary } from "@/server/tasks/queries";
import { receivedIn, wonIn } from "./definitions";

/** Zoveel regels per blok in "Aandacht nodig"; de rest staat achter de link. */
export const ATTENTION_LIMIT = 5;

/** Alles op het dashboard. Totalen die uit een grafiek volgen worden opgeteld, niet nog een keer geteld. */
export async function getDashboard(ctx: OrgContext, period: Period) {
  const { timezone } = ctx.organization;
  const date = today(timezone);
  const range = periodRange(period, date);
  const previous = previousRange(period, date);

  const [stages, perStage, perSource, previousNewLeads, won, withoutStep, waitingLeads, tasks] = await Promise.all([
    listStages(ctx),
    ctx.db.lead.groupBy({ by: ["stageId"], _count: true }),
    ctx.db.lead.groupBy({ by: ["source"], where: receivedIn(range, timezone), _count: true }),
    ctx.db.lead.count({ where: receivedIn(previous, timezone) }),
    ctx.db.lead.count({ where: wonIn(range, timezone) }),
    ctx.db.lead.count({ where: withoutNextStep }),
    ctx.db.lead.findMany({
      where: withoutNextStep,
      orderBy: [{ receivedAt: "asc" }, { id: "asc" }],
      take: ATTENTION_LIMIT,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        company: true,
        email: true,
        receivedAt: true,
        stage: { select: { name: true, color: true } },
      },
    }),
    getTaskSummary(ctx, ATTENTION_LIMIT),
  ]);

  const stageCounts = new Map(perStage.map((row) => [row.stageId, row._count]));
  const sourceCounts = new Map(perSource.map((row) => [row.source, row._count]));
  const leadsPerStage = stages.map((stage) => ({ ...stage, count: stageCounts.get(stage.id) ?? 0 }));
  const newLeadsPerSource = LEAD_SOURCES.map((source) => ({ source, count: sourceCounts.get(source) ?? 0 })).sort(
    (a, b) => b.count - a.count,
  );
  const sum = (rows: { count: number }[]) => rows.reduce((total, { count }) => total + count, 0);

  return {
    today: date,
    range,
    previous,
    totalLeads: sum(leadsPerStage),
    openLeads: sum(leadsPerStage.filter((stage) => stage.type === "OPEN")),
    newLeads: sum(newLeadsPerSource),
    previousNewLeads,
    won,
    leadsPerStage,
    newLeadsPerSource,
    withoutNextStep: withoutStep,
    waitingLeads: waitingLeads.map((lead) => ({
      id: lead.id,
      name: leadName(lead),
      company: lead.company,
      stage: lead.stage,
      receivedAt: lead.receivedAt,
    })),
    ...tasks,
  };
}
export type DashboardData = Awaited<ReturnType<typeof getDashboard>>;
