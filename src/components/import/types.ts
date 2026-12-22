import type { ColumnMapping } from "@/lib/import/columns";
import type { CsvFile } from "@/lib/import/csv";
import type { RawImportRow, RowPlan } from "@/lib/import/rows";
import type { LeadSource } from "@/lib/leads";

export type ImportFile = CsvFile & { name: string; mapping: ColumnMapping };

export type ImportDefaultValues = {
  source: LeadSource | "";
  sourceDetail: string;
  stageId: string;
  ownerId: string;
  tags: string[];
};

/** Uitkomst van de controle, in de volgorde van het bestand. */
export type ImportCheck = { rows: RawImportRow[]; plans: RowPlan[] };
