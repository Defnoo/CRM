-- AlterTable
ALTER TABLE "user" ADD COLUMN     "twoFactorEnabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "twoFactor" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "backupCodes" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT true,
    "failedVerificationCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMPTZ(3),

    CONSTRAINT "twoFactor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "twoFactor_userId_key" ON "twoFactor"("userId");

-- AddForeignKey
ALTER TABLE "twoFactor" ADD CONSTRAINT "twoFactor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Dagelijkse opschoning. De app-rol mag append-only-tabellen niet wijzigen; deze functies wel, maar alleen binnen
-- de ingestelde organisatie (RLS is geforceerd) en nooit voor iets dat jonger is dan 30 dagen.

-- Verwijdert leads die langer dan 30 dagen in de prullenbak zitten, met alles wat eraan hangt (cascade), en haalt
-- hun gegevens uit de auditlog. Wie wat wanneer deed, blijft staan. Geeft de id's terug.
CREATE FUNCTION purge_deleted_leads() RETURNS SETOF text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  org text := current_setting('app.current_org_id', true);
  lead_ids text[];
  task_ids text[];
BEGIN
  SELECT array_agg("id") INTO lead_ids FROM (
    SELECT "id" FROM "Lead"
    WHERE "organizationId" = org AND "deletedAt" < now() - interval '30 days'
    FOR UPDATE
  ) expired;
  IF lead_ids IS NULL THEN RETURN; END IF;

  SELECT array_agg("id") INTO task_ids FROM "Task" WHERE "organizationId" = org AND "leadId" = ANY(lead_ids);
  UPDATE "AuditLog" SET "changes" = '{}'
    WHERE "organizationId" = org AND "entityType" = 'Lead' AND "entityId" = ANY(lead_ids);
  UPDATE "AuditLog" SET "changes" = '{}'
    WHERE "organizationId" = org AND "entityType" = 'Task' AND "entityId" = ANY(task_ids);
  DELETE FROM "Lead" WHERE "organizationId" = org AND "id" = ANY(lead_ids);
  RETURN QUERY SELECT unnest(lead_ids);
END $$;

-- Verwijdert outbox-events die langer dan 30 dagen geleden verzonden zijn.
CREATE FUNCTION purge_dispatched_events() RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  purged integer;
BEGIN
  DELETE FROM "OutboxEvent"
    WHERE "organizationId" = current_setting('app.current_org_id', true)
      AND "dispatchedAt" < now() - interval '30 days';
  GET DIAGNOSTICS purged = ROW_COUNT;
  RETURN purged;
END $$;

-- Postgres geeft nieuwe functies standaard aan iedereen; crm_app heeft het recht al via ALTER DEFAULT PRIVILEGES.
REVOKE EXECUTE ON FUNCTION purge_deleted_leads(), purge_dispatched_events() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION purge_deleted_leads(), purge_dispatched_events() TO crm_app;
