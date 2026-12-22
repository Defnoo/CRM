import "server-only";
import { cache } from "react";
import { forbidden, notFound } from "next/navigation";
import { can, isOrgRole, type OrgRole, type Permission } from "@/server/auth/permissions";
import { requireUser, type SessionUser } from "@/server/auth/session";
import { basePrisma } from "@/server/db/client";
import {
  createTenantDb,
  runTenantTransaction,
  type TenantDb,
  type TransactionOptions,
} from "@/server/db/tenant-client";
import { createRecorder, type RecordFn } from "@/server/recorder";

export type OrgContext = {
  organization: { id: string; slug: string; name: string; timezone: string; archivedAt: Date | null };
  actor: { type: "USER"; userId: string; name: string; role: OrgRole; isPlatformAdmin: boolean };
  can: (...permission: Permission) => boolean;
  /** Tenant-gebonden databaseclient: elke query is al beperkt tot deze organisatie. */
  db: TenantDb;
  /** Eén transactie voor een schrijfactie, met `record` voor audit, tijdlijn en outbox in dezelfde transactie. */
  transaction: <T>(fn: (tx: TenantDb, record: RecordFn) => Promise<T>, options?: TransactionOptions) => Promise<T>;
};

/**
 * De centrale toegangscheck (ARCHITECTURE.md §2.1). Het lidmaatschap komt altijd vers uit de database.
 * `null` = de organisatie bestaat niet óf de gebruiker is geen lid. Dat onderscheid geven we bewust
 * niet door, zodat het bestaan van een organisatie niet uitlekt.
 */
export async function loadOrgContext(
  user: Pick<SessionUser, "id" | "name" | "isPlatformAdmin">,
  orgSlug: string,
): Promise<OrgContext | null> {
  const member = await basePrisma().member.findFirst({
    where: { userId: user.id, organization: { slug: orgSlug } },
    select: {
      role: true,
      organization: { select: { id: true, slug: true, name: true, timezone: true, archivedAt: true } },
    },
  });
  if (!member || !isOrgRole(member.role)) return null;

  const { organization, role } = member;
  const scope = { organizationId: organization.id, role };
  const actor = {
    type: "USER",
    userId: user.id,
    name: user.name,
    role,
    isPlatformAdmin: user.isPlatformAdmin,
  } as const;
  return {
    organization,
    actor,
    can: (...permission) => can({ role, isPlatformAdmin: user.isPlatformAdmin }, ...permission),
    db: createTenantDb(scope),
    transaction: (fn, options) =>
      runTenantTransaction(scope, (tx) => fn(tx, createRecorder(tx, organization.id, actor)), options),
  };
}

/** Eén databasecheck per request, gedeeld door layout, pagina en geneste componenten. */
const getOrgContext = cache(async (orgSlug: string): Promise<OrgContext> => {
  const context = await loadOrgContext(await requireUser(), orgSlug);
  if (!context) notFound();
  return context;
});

/** Voor elke pagina en layout onder /o/[orgSlug]. Geen lid → 404, te weinig rechten → 403. */
export async function requireOrgPage(orgSlug: string, permission?: Permission): Promise<OrgContext> {
  const context = await getOrgContext(orgSlug);
  if (permission && !context.can(...permission)) forbidden();
  return context;
}
