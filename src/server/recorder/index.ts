import "server-only";
import type { SystemMetadata } from "@/lib/leads";
import type { TenantDb } from "@/server/db/tenant-client";

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
/** { veld: [oud, nieuw] } */
export type Changes = Record<string, [Json, Json]>;

export type RecordEntry = {
  /** Bijv. "lead.stage_changed". Ook het type van het outbox-event. */
  action: string;
  entityType: "Lead" | "Activity" | "Task" | "ImportJob" | "Member" | "Organization";
  entityId: string;
  changes?: Changes;
  /** Zichtbare SYSTEM-regel in de tijdlijn van een lead. */
  timeline?: { leadId: string; metadata: SystemMetadata };
  /** Outbox-event voor automatiseringen. Alleen id's en codes, geen persoonsgegevens. */
  event?: { [key: string]: Json };
};

export type RecordFn = (...entries: RecordEntry[]) => Promise<void>;
/** SYSTEM: de dagelijkse opschoning. */
export type RecordActor = { type: "USER"; userId: string } | { type: "SYSTEM"; userId: null };

/**
 * Legt vast wat er gebeurde: auditregel, eventueel een tijdlijnregel en een outbox-event. Bestaat alleen
 * binnen een transactie (ctx.transaction), zodat de log nooit afwijkt van de wijziging zelf.
 */
export function createRecorder(
  tx: Pick<TenantDb, "auditLog" | "activity" | "outboxEvent">,
  organizationId: string,
  actor: RecordActor,
): RecordFn {
  const by = { organizationId, actorType: actor.type, actorId: actor.userId };
  return async (...entries) => {
    if (entries.length === 0) return;
    await tx.auditLog.createMany({
      data: entries.map(({ action, entityType, entityId, changes = {} }) => ({
        ...by,
        action,
        entityType,
        entityId,
        changes,
      })),
    });
    const timeline = entries.flatMap((entry) => entry.timeline ?? []);
    if (timeline.length > 0) {
      await tx.activity.createMany({
        data: timeline.map(({ leadId, metadata }) => ({
          organizationId,
          leadId,
          type: "SYSTEM" as const,
          metadata,
          createdById: actor.userId,
        })),
      });
    }
    const events = entries.filter((entry) => entry.event);
    if (events.length > 0) {
      await tx.outboxEvent.createMany({
        data: events.map(({ action, entityType, entityId, event }) => ({
          ...by,
          type: action,
          aggregateType: entityType,
          aggregateId: entityId,
          payload: event,
        })),
      });
    }
  };
}

function toJson(value: unknown): Json {
  if (value instanceof Date) return value.toISOString();
  return (value ?? null) as Json;
}

/** Alleen de velden die echt anders zijn. */
export function diff(before: Record<string, unknown>, after: Record<string, unknown>): Changes {
  const changes: Changes = {};
  for (const key of Object.keys(after)) {
    const [from, to] = [toJson(before[key]), toJson(after[key])];
    if (JSON.stringify(from) !== JSON.stringify(to)) changes[key] = [from, to];
  }
  return changes;
}
