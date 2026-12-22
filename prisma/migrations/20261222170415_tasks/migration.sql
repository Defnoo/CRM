-- CreateTable
CREATE TABLE "Task" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "leadId" TEXT,
    "title" TEXT NOT NULL,
    "notes" TEXT,
    "dueDate" DATE NOT NULL,
    "dueTime" TIME(0),
    "assigneeId" TEXT NOT NULL,
    "completedAt" TIMESTAMPTZ(3),
    "completedById" TEXT,
    "recurrenceRule" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Task_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Task_organizationId_assigneeId_completedAt_dueDate_idx" ON "Task"("organizationId", "assigneeId", "completedAt", "dueDate");

-- CreateIndex
CREATE INDEX "Task_open_lead_idx" ON "Task"("organizationId", "leadId") WHERE ("completedAt" IS NULL);

-- CreateIndex
CREATE INDEX "Task_open_due_idx" ON "Task"("organizationId", "dueDate") WHERE ("completedAt" IS NULL);

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_organizationId_leadId_fkey" FOREIGN KEY ("organizationId", "leadId") REFERENCES "Lead"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_organizationId_assigneeId_fkey" FOREIGN KEY ("organizationId", "assigneeId") REFERENCES "member"("organizationId", "userId") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_completedById_fkey" FOREIGN KEY ("completedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Handgeschreven deel (ARCHITECTURE.md §1.3 en §2.2).
ALTER TABLE "Task" ADD CONSTRAINT "Task_title_check" CHECK (btrim("title") <> '');
ALTER TABLE "Task" ADD CONSTRAINT "Task_completed_check" CHECK ("completedAt" IS NOT NULL OR "completedById" IS NULL);

ALTER TABLE "Task" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Task" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "Task"
  USING ("organizationId" = current_setting('app.current_org_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
