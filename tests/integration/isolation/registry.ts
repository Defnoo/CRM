import type { OrgContext } from "@/server/context/org-context";
import type { TENANT_MODELS } from "@/server/db/tenant-scope";

/** Elk bedrijfsmodel met organizationId. Een nieuw model hoort hier bij, anders faalt de volledigheidstest. */
export type BusinessModel = Exclude<keyof typeof TENANT_MODELS, "Organization">;

type Entry = {
  /** Geldige gegevens voor een nieuw record, zonder organizationId. */
  create: (ctx: OrgContext) => Promise<Record<string, unknown>>;
  /** Een onschuldige wijziging. */
  update: Record<string, unknown>;
  /** Tabellen van Better Auth hebben geen RLS; daar bewaakt alleen de tenantclient de grens. */
  rls: boolean;
  /** Verwijzingen naar andere bedrijfstabellen: gegevens uit een andere organisatie moeten geweigerd worden. */
  foreignLinks?: (other: OrgContext) => Promise<Record<string, unknown>[]>;
};

const anyPipeline = (ctx: OrgContext) => ctx.db.pipeline.findFirstOrThrow({ select: { id: true } });

export const ISOLATION_REGISTRY: Record<BusinessModel, Entry> = {
  Member: {
    create: async () => {
      const { createUser } = await import("../../helpers/factories");
      return { userId: (await createUser()).id, role: "viewer" };
    },
    update: { role: "editor" },
    rls: false,
  },
  Pipeline: { create: async () => ({ name: "Extra" }), update: { name: "Gewijzigd" }, rls: true },
  PipelineStage: {
    create: async (ctx) => ({
      pipelineId: (await anyPipeline(ctx)).id,
      name: "Extra",
      color: "#000000",
      order: 99,
      type: "OPEN",
    }),
    update: { name: "Gewijzigd" },
    rls: true,
    foreignLinks: async (other) => [{ pipelineId: (await anyPipeline(other)).id }],
  },
  LostReason: { create: async () => ({ label: "Extra", order: 99 }), update: { label: "Gewijzigd" }, rls: true },
};
