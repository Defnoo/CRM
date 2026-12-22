import "server-only";
import type { OrgContext } from "@/server/context/org-context";

export function listStages(ctx: OrgContext) {
  return ctx.db.pipelineStage.findMany({
    where: { archivedAt: null, pipeline: { isDefault: true } },
    orderBy: { order: "asc" },
    select: { id: true, name: true, color: true, type: true },
  });
}
