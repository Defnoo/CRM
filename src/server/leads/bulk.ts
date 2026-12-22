import "server-only";
import type { BulkUpdateLeadsInput } from "@/lib/schemas/lead";
import { AppError } from "@/server/context/errors";
import type { OrgContext } from "@/server/context/org-context";
import { changeLeadStage, restoreLead, softDeleteLead, updateLead } from "./service";

/** `reason`: waarom de eerste mislukte lead mislukte. */
export type BulkResult = { done: number; failed: number; reason?: string };

const MAX_TAGS = 20;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * Een bulkactie is per lead precies dezelfde actie als op het profiel, met een eigen transactie, auditregel en
 * tijdlijnregel. Eén lead die niet lukt (net verwijderd bijvoorbeeld) houdt de rest niet tegen.
 */
async function forEachLead(leadIds: string[], apply: (leadId: string) => Promise<unknown>): Promise<BulkResult> {
  const result: BulkResult = { done: 0, failed: 0 };
  for (const leadId of new Set(leadIds)) {
    try {
      await apply(leadId);
      result.done++;
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      result.failed++;
      result.reason ??= Object.values(error.fieldErrors ?? {})[0] ?? error.message;
    }
  }
  return result;
}

export function bulkUpdateLeads(ctx: OrgContext, { leadIds, change }: BulkUpdateLeadsInput): Promise<BulkResult> {
  return forEachLead(leadIds, (leadId) => {
    switch (change.type) {
      case "stage": {
        const { stageId, lostReasonId, lostReasonText } = change;
        return changeLeadStage(ctx, { leadId, stageId, lostReasonId, lostReasonText }, "BULK");
      }
      case "owner":
        return updateLead(ctx, { leadId, ownerId: change.ownerId });
      case "addTag":
        return updateLead(ctx, {
          leadId,
          tags: (current) => {
            if (current.some((tag) => same(tag, change.tag))) return current;
            if (current.length >= MAX_TAGS) throw new AppError(`Maximaal ${MAX_TAGS} tags per lead`);
            return [...current, change.tag];
          },
        });
      case "removeTag":
        return updateLead(ctx, { leadId, tags: (current) => current.filter((tag) => !same(tag, change.tag)) });
    }
  });
}

export function bulkDeleteLeads(ctx: OrgContext, { leadIds }: { leadIds: string[] }): Promise<BulkResult> {
  return forEachLead(leadIds, (leadId) => softDeleteLead(ctx, { leadId }));
}

export function bulkRestoreLeads(ctx: OrgContext, { leadIds }: { leadIds: string[] }): Promise<BulkResult> {
  return forEachLead(leadIds, (leadId) => restoreLead(ctx, { leadId }));
}
