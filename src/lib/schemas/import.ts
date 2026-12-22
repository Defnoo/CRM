import { z } from "zod";
import { IMPORT_FIELDS } from "@/lib/import/columns";
import { BATCH_SIZE, EMAIL_CHECK_SIZE, MAX_ROWS } from "@/lib/import/limits";
import { IDENTITY_MESSAGE, idSchema, leadFields } from "./lead";

/** Eén rij uit het bestand: dezelfde veldregels als het formulier. Bron, fase, eigenaar en tags gelden voor alles. */
export const importRowSchema = leadFields
  .omit({ source: true, sourceDetail: true, ownerId: true, tags: true })
  .partial()
  .refine((lead) => lead.firstName || lead.company || lead.email, { message: IDENTITY_MESSAGE });

export const importDefaultsSchema = leadFields
  .pick({ source: true, sourceDetail: true, ownerId: true, tags: true })
  .extend({ stageId: idSchema });

export const checkImportEmailsSchema = z.object({ emails: z.array(z.string().max(254)).max(EMAIL_CHECK_SIZE) });

export const startImportSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  totalRows: z.int().min(1).max(MAX_ROWS),
  mapping: z.array(z.object({ column: z.string().max(500), field: z.enum(IMPORT_FIELDS) })).min(1),
  defaults: importDefaultsSchema,
});

export const importBatchSchema = z.object({
  jobId: idSchema,
  /** Hoeveel rijen er vóór deze batch al verwerkt zijn. Daarmee is opnieuw versturen veilig. */
  offset: z.int().min(0).max(MAX_ROWS),
  rows: z
    .array(
      z.object({
        values: z.partialRecord(z.enum(IMPORT_FIELDS), z.string()),
        hasExtraColumns: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(BATCH_SIZE),
});

export type ImportRow = z.output<typeof importRowSchema>;
export type ImportDefaults = z.output<typeof importDefaultsSchema>;
export type StartImportInput = z.output<typeof startImportSchema>;
export type ImportBatchInput = z.output<typeof importBatchSchema>;
