import "server-only";

/**
 * Modellen die via de tenantclient te benaderen zijn, met de kolom waarop ze begrensd worden.
 * Een model dat hier niet staat, wordt geweigerd. Zo faalt een vergeten model dicht in plaats van open.
 */
export const TENANT_MODELS = {
  Organization: "id",
  Member: "organizationId",
  Pipeline: "organizationId",
  PipelineStage: "organizationId",
  LostReason: "organizationId",
  Lead: "organizationId",
  Tag: "organizationId",
  LeadTag: "organizationId",
  LeadStageEvent: "organizationId",
  Activity: "organizationId",
  Task: "organizationId",
  ImportJob: "organizationId",
  AuditLog: "organizationId",
  OutboxEvent: "organizationId",
} as const satisfies Record<string, "id" | "organizationId">;

export class TenantScopeError extends Error {
  override name = "TenantScopeError";
}

type Args = Record<string, unknown>;

const WHERE_OPERATIONS = new Set([
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
  "update",
  "updateMany",
  "updateManyAndReturn",
  "delete",
  "deleteMany",
  "upsert",
]);
const CREATE_OPERATIONS = new Set(["create", "createMany", "createManyAndReturn", "upsert"]);
const UPDATE_OPERATIONS = new Set(["update", "updateMany", "updateManyAndReturn", "upsert"]);

const RELATION_WRITES = new Set([
  "create",
  "createMany",
  "connect",
  "connectOrCreate",
  "disconnect",
  "delete",
  "deleteMany",
  "update",
  "updateMany",
  "upsert",
]);

/** Geneste schrijfacties (`{ members: { connect: … } }`) lopen buiten de tenantcontrole om. */
function assertNoRelationWrites(model: string, data: Args) {
  for (const [field, value] of Object.entries(data)) {
    if (value === null || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) continue;
    const keys = Object.keys(value);
    if (keys.length > 0 && keys.every((key) => RELATION_WRITES.has(key))) {
      throw new TenantScopeError(`Geneste schrijfactie op ${model}.${field} is niet toegestaan in de tenantclient.`);
    }
  }
}

function assertSameTenant(model: string, value: unknown, organizationId: string) {
  if (value !== undefined && value !== organizationId) {
    throw new TenantScopeError(`Afwijkende organisatie bij ${model}.`);
  }
}

/** Begrenst de argumenten van één Prisma-operatie tot de organisatie. Gooit bij alles wat daarbuiten wijst. */
export function scopeArgs(organizationId: string, model: string | undefined, operation: string, input: unknown): Args {
  if (!organizationId) throw new TenantScopeError("Organisatie ontbreekt.");
  if (!model) throw new TenantScopeError(`${operation} is niet toegestaan in de tenantclient.`);
  const column = (TENANT_MODELS as Record<string, "id" | "organizationId" | undefined>)[model];
  if (!column) throw new TenantScopeError(`Model ${model} is niet beschikbaar in de tenantclient.`);
  if (!WHERE_OPERATIONS.has(operation) && !CREATE_OPERATIONS.has(operation)) {
    throw new TenantScopeError(`Operatie ${operation} is niet toegestaan in de tenantclient.`);
  }
  if (model === "Organization" && (CREATE_OPERATIONS.has(operation) || operation.startsWith("delete"))) {
    throw new TenantScopeError("Organisaties aanmaken of verwijderen kan niet via de tenantclient.");
  }

  const args: Args = { ...(input as Args | undefined) };

  if (WHERE_OPERATIONS.has(operation)) {
    const where = (args.where ?? {}) as Args;
    assertSameTenant(model, where[column], organizationId);
    args.where = { ...where, [column]: organizationId };
    // Verwijderde leads doen niet mee, tenzij de aanroeper zelf iets over deletedAt zegt. `deletedAt: undefined`
    // betekent dus: allebei.
    if (model === "Lead" && !("deletedAt" in where)) (args.where as Args).deletedAt = null;
  }

  const scopeCreate = (data: Args): Args => {
    assertNoRelationWrites(model, data);
    assertSameTenant(model, data[column], organizationId);
    return { ...data, [column]: organizationId };
  };
  if (operation === "upsert") {
    args.create = scopeCreate(args.create as Args);
  } else if (CREATE_OPERATIONS.has(operation)) {
    args.data = Array.isArray(args.data) ? (args.data as Args[]).map(scopeCreate) : scopeCreate(args.data as Args);
  }

  if (UPDATE_OPERATIONS.has(operation)) {
    const data = (operation === "upsert" ? args.update : args.data) as Args;
    assertNoRelationWrites(model, data);
    assertSameTenant(model, data[column], organizationId);
  }

  return args;
}
