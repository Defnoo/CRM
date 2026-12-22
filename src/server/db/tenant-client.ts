import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { basePrisma } from "./client";
import { scopeArgs, TenantScopeError } from "./tenant-scope";

/**
 * De tenant-gebonden client (ARCHITECTURE.md §2.2). Elke query:
 *  1. krijgt het organisatiefilter (scopeArgs), en
 *  2. draait in een transactie die eerst app.current_org_id en app.current_role zet, zodat RLS
 *     in de database hetzelfde nog een keer afdwingt.
 */
export type TenantDb = Omit<
  PrismaClient,
  `$${string}` | "user" | "session" | "account" | "verification" | "rateLimit" | "invitation"
>;

export type TenantScope = { organizationId: string; role: string };

type RawExecutor = Pick<PrismaClient, "$executeRaw">;

/** Zet de organisatie en rol voor RLS, alleen voor de lopende transactie. */
export function setTenant(client: RawExecutor, { organizationId, role }: TenantScope) {
  return client.$executeRaw`SELECT set_config('app.current_org_id', ${organizationId}, true), set_config('app.current_role', ${role}, true)`;
}

/** Client voor losse queries: elke query is een eigen korte transactie. */
export function createTenantDb(scope: TenantScope): TenantDb {
  const base = basePrisma();
  return base.$extends({
    name: "tenant",
    query: {
      async $allOperations({ model, operation, args, query }) {
        const scoped = scopeArgs(scope.organizationId, model, operation, args);
        const [, result] = await base.$transaction([setTenant(base, scope), query(scoped as typeof args)]);
        return result;
      },
    },
  }) as unknown as TenantDb;
}

/** `timeout` in milliseconden; standaard de 5 seconden van Prisma. */
export type TransactionOptions = { timeout?: number };

/** Eén transactie voor schrijfacties die samen moeten slagen, met dezelfde begrenzing. */
export function runTenantTransaction<T>(
  scope: TenantScope,
  fn: (tx: TenantDb) => Promise<T>,
  options?: TransactionOptions,
): Promise<T> {
  let tenantSet = false;
  const client = basePrisma().$extends({
    name: "tenant-transaction",
    query: {
      async $allOperations({ model, operation, args, query }) {
        // Alleen de allereerste set_config hieronder mag als raw query door.
        if (!model && !tenantSet) return query(args);
        if (!tenantSet) throw new TenantScopeError("Organisatie is nog niet ingesteld.");
        return query(scopeArgs(scope.organizationId, model, operation, args) as typeof args);
      },
    },
  });
  return client.$transaction(async (tx) => {
    await setTenant(tx as unknown as RawExecutor, scope);
    tenantSet = true;
    return fn(tx as unknown as TenantDb);
  }, options);
}
