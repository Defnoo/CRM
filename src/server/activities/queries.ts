import "server-only";
import type { ActivityType, SystemMetadata } from "@/lib/leads";
import { canEditActivity } from "@/server/auth/permissions";
import type { OrgContext } from "@/server/context/org-context";
import { visibleActivities } from "./service";

/** De tijdlijn van een lead, nieuwste eerst. `now` gaat mee zodat server en browser dezelfde tijden tonen. */
export async function getTimeline(ctx: OrgContext, leadId: string, options: { type?: ActivityType; limit: number }) {
  const rows = await ctx.db.activity.findMany({
    where: { leadId, ...visibleActivities(ctx), ...(options.type ? { type: options.type } : {}) },
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
    take: options.limit + 1,
    select: {
      id: true,
      type: true,
      body: true,
      outcome: true,
      visibility: true,
      occurredAt: true,
      createdAt: true,
      createdById: true,
      metadata: true,
      createdBy: { select: { name: true } },
    },
  });
  const now = new Date();
  return {
    now,
    hasMore: rows.length > options.limit,
    items: rows.slice(0, options.limit).map(({ createdBy, createdById, createdAt, metadata, visibility, ...row }) => ({
      ...row,
      isInternal: visibility === "OWNERS",
      authorName: createdBy?.name ?? null,
      system: row.type === "SYSTEM" ? (metadata as unknown as SystemMetadata) : null,
      canEdit:
        !ctx.organization.archivedAt && canEditActivity(ctx.actor, { type: row.type, createdById, createdAt }, now),
    })),
  };
}
export type TimelineEntry = Awaited<ReturnType<typeof getTimeline>>["items"][number];
