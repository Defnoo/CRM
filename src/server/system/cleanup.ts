import "server-only";
import { logUnexpectedError } from "@/server/context/errors";
import { basePrisma } from "@/server/db/client";
import { setTenant } from "@/server/db/tenant-client";
import { createRecorder } from "@/server/recorder";

const HOUR_MS = 60 * 60 * 1000;
/** Ruim genoeg voor een grote prullenbak na een mislukte import. */
const TIMEOUT_MS = 120_000;

export type CleanupResult = { organizations: number; failed: number; leads: number; events: number };

/**
 * De dagelijkse opschoning (Railway-cron, `npm run job:cleanup`): leads die langer dan 30 dagen in de prullenbak
 * zitten, verzonden outbox-events en verlopen gegevens van Better Auth. Ook voor gearchiveerde organisaties: de
 * bewaartermijn loopt daar gewoon door. Vaker draaien kan geen kwaad.
 */
export async function runDailyCleanup(): Promise<CleanupResult> {
  const organizations = await basePrisma().organization.findMany({ select: { id: true } });
  const result: CleanupResult = { organizations: organizations.length, failed: 0, leads: 0, events: 0 };

  for (const { id: organizationId } of organizations) {
    try {
      const { leads, events } = await cleanOrganization(organizationId);
      result.leads += leads;
      result.events += events;
    } catch (error) {
      // Een fout bij de ene organisatie mag de andere niet ophouden.
      logUnexpectedError("dailyCleanup", error);
      result.failed++;
    }
  }
  await cleanAuthTables();
  return result;
}

/** Eigen transactie met alleen deze organisatie ingesteld: RLS geldt ook binnen de databasefuncties. */
function cleanOrganization(organizationId: string): Promise<{ leads: number; events: number }> {
  return basePrisma().$transaction(
    async (tx) => {
      await setTenant(tx, { organizationId, role: "system" });
      const purged = await tx.$queryRaw<{ id: string }[]>`SELECT purge_deleted_leads() AS id`;
      const [{ events }] = await tx.$queryRaw<{ events: number }[]>`SELECT purge_dispatched_events() AS events`;
      const record = createRecorder(tx, organizationId, { type: "SYSTEM", userId: null });
      await record(...purged.map(({ id }) => ({ action: "lead.purged", entityType: "Lead" as const, entityId: id })));
      return { leads: purged.length, events };
    },
    { timeout: TIMEOUT_MS },
  );
}

async function cleanAuthTables(): Promise<void> {
  const now = new Date();
  await basePrisma().session.deleteMany({ where: { expiresAt: { lt: now } } });
  await basePrisma().verification.deleteMany({ where: { expiresAt: { lt: now } } });
  await basePrisma().rateLimit.deleteMany({ where: { lastRequest: { lt: now.getTime() - HOUR_MS } } });
}
