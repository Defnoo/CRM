import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { normalizeEmail } from "@/lib/normalize";
import { emailsIn, planRows, type RowErrors } from "@/lib/import/rows";
import {
  importDefaultsSchema,
  type ImportBatchInput,
  type ImportDefaults,
  type StartImportInput,
} from "@/lib/schemas/import";
import { AppError, logUnexpectedError, MESSAGES } from "@/server/context/errors";
import type { OrgContext } from "@/server/context/org-context";
import type { TenantDb } from "@/server/db/tenant-client";
import { insertLeads } from "@/server/leads/service";
import type { RecordFn } from "@/server/recorder";

const JOB_NOT_FOUND = "Deze import bestaat niet (meer).";
const OUT_OF_STEP = "Deze import loopt niet meer gelijk met de server. Begin opnieuw; dubbelen worden overgeslagen.";
const ATTEMPTS = 3;
const TIMEOUT_MS = 30_000;

export type ImportCounts = { created: number; skipped: number; failed: number };
export type ImportBatchResult = {
  /** Totalen van de hele import tot nu toe. */
  counts: ImportCounts;
  isDone: boolean;
  /** Foute rijen in deze batch, met hun plek in de batch. */
  errors: { index: number; errors: RowErrors }[];
};

/** Welke e-mailadressen al in het CRM staan, genormaliseerd. */
export async function findExistingEmails(db: Pick<TenantDb, "lead">, emails: string[]): Promise<Set<string>> {
  const wanted = [...new Set(emails.map(normalizeEmail).filter(Boolean))];
  if (wanted.length === 0) return new Set();
  const leads = await db.lead.findMany({
    where: { emailNormalized: { in: wanted } },
    select: { emailNormalized: true },
  });
  return new Set(leads.map((lead) => lead.emailNormalized!));
}

export async function startImport(ctx: OrgContext, input: StartImportInput): Promise<{ jobId: string }> {
  const { fileName, totalRows, mapping, defaults } = input;
  return ctx.transaction(async (tx, record) => {
    // Controleert fase en eigenaar en maakt de tags aan, zodat een fout vóór de eerste rij blijkt.
    await insertLeads(ctx, tx, record, [], defaults, "IMPORT");
    const job = await tx.importJob.create({
      data: {
        organizationId: ctx.organization.id,
        fileName,
        totalRows,
        mapping,
        defaults,
        status: "RUNNING",
        startedAt: new Date(),
        createdById: ctx.actor.userId,
      },
      select: { id: true },
    });
    await record({
      action: "import.started",
      entityType: "ImportJob",
      entityId: job.id,
      changes: { fileName: [null, fileName], totalRows: [null, totalRows] },
    });
    return { jobId: job.id };
  });
}

type Job = Prisma.ImportJobGetPayload<object>;
const processedRows = (job: Job) => job.createdCount + job.skippedCount + job.errorCount;
const countsOf = (job: Job): ImportCounts => ({
  created: job.createdCount,
  skipped: job.skippedCount,
  failed: job.errorCount,
});

/**
 * Verwerkt de volgende rijen van een import in één transactie. Dezelfde batch nog een keer sturen (na een
 * weggevallen verbinding) is veilig: `offset` hoort bij precies één stand van de teller.
 */
export async function importBatch(ctx: OrgContext, input: ImportBatchInput): Promise<ImportBatchResult> {
  const { jobId, offset, rows } = input;
  const timeZone = ctx.organization.timezone;
  const end = offset + rows.length;

  const load = async () => {
    const job = await ctx.db.importJob.findUnique({ where: { id: jobId } });
    if (!job) throw new AppError(JOB_NOT_FOUND);
    return job;
  };
  const toResult = (job: Job, isWholeBatchFailed = false): ImportBatchResult => ({
    counts: countsOf(job),
    isDone: job.status === "COMPLETED",
    errors: planRows(rows, new Set(), timeZone).flatMap((plan, index) => {
      if (plan.status === "error") return { index, errors: plan.errors };
      return isWholeBatchFailed ? { index, errors: { row: "Opslaan is niet gelukt. Importeer deze rij opnieuw" } } : [];
    }),
  });

  for (let attempt = 1; ; attempt++) {
    const job = await load();
    if (end <= processedRows(job)) return toResult(job); // deze batch was al verwerkt
    if (offset !== processedRows(job) || end > job.totalRows || job.status !== "RUNNING") {
      throw new AppError(OUT_OF_STEP);
    }
    const defaults = importDefaultsSchema.parse(job.defaults);
    try {
      const updated = await ctx.transaction(
        async (tx, record) => {
          await claim(tx, job);
          const added = await insertRows(ctx, tx, record, job, defaults, rows);
          return advance(tx, record, job, added);
        },
        { timeout: TIMEOUT_MS },
      );
      return toResult(updated);
    } catch (error) {
      if (error instanceof AppError) throw error;
      // Meestal maakte iemand anders net een lead met hetzelfde e-mailadres. Die is bij een nieuwe poging dubbel.
      if (attempt < ATTEMPTS) continue;
      logUnexpectedError("importBatch", error);
      if (error instanceof BusyError) throw new AppError(MESSAGES.unexpected);
      // Eén mislukte batch houdt de rest van het bestand niet tegen.
      const failed = await ctx.transaction(async (tx, record) => {
        await claim(tx, job);
        return advance(tx, record, job, { created: 0, skipped: 0, failed: rows.length });
      });
      return toResult(failed, true);
    }
  }
}

/** Een ander verzoek verwerkte deze batch intussen. */
class BusyError extends Error {
  override name = "BusyError";
}

/** Vergrendelt de import tot het einde van de transactie, mits de teller nog staat waar we hem lazen. */
async function claim(tx: TenantDb, job: Job) {
  const { id, status, createdCount, skippedCount, errorCount } = job;
  const { count } = await tx.importJob.updateMany({
    where: { id, status, createdCount, skippedCount, errorCount },
    data: { status },
  });
  if (count === 0) throw new BusyError();
}

async function insertRows(
  ctx: OrgContext,
  tx: TenantDb,
  record: RecordFn,
  job: Job,
  defaults: ImportDefaults,
  rows: ImportBatchInput["rows"],
): Promise<ImportCounts> {
  const plans = planRows(rows, await findExistingEmails(tx, emailsIn(rows)), ctx.organization.timezone);
  const leads = plans.flatMap((plan) => (plan.status === "new" ? plan.lead : []));
  await insertLeads(ctx, tx, record, leads, defaults, "IMPORT", { id: job.id, fileName: job.fileName });
  return {
    created: leads.length,
    skipped: plans.filter((plan) => plan.status === "duplicate").length,
    failed: plans.filter((plan) => plan.status === "error").length,
  };
}

/** Telt de batch op en rondt de import af na de laatste rij. */
async function advance(
  tx: TenantDb,
  record: RecordFn,
  job: Job,
  { created, skipped, failed }: ImportCounts,
): Promise<Job> {
  const isDone = processedRows(job) + created + skipped + failed === job.totalRows;
  const updated = await tx.importJob.update({
    where: { id: job.id },
    data: {
      createdCount: job.createdCount + created,
      skippedCount: job.skippedCount + skipped,
      errorCount: job.errorCount + failed,
      ...(isDone ? { status: "COMPLETED", finishedAt: new Date() } : {}),
    },
  });
  if (isDone) {
    const counts = countsOf(updated);
    await record({
      action: "import.completed",
      entityType: "ImportJob",
      entityId: job.id,
      changes: {
        created: [null, counts.created],
        skipped: [null, counts.skipped],
        failed: [null, counts.failed],
      },
      event: counts,
    });
  }
  return updated;
}
