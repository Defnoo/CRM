import { fromDateTimeInput } from "@/lib/dates";
import { normalizeEmail } from "@/lib/normalize";
import { importRowSchema, type ImportRow } from "@/lib/schemas/import";
import { IMPORT_FIELDS, type ColumnMapping, type ImportField } from "./columns";
import type { CsvRow } from "./csv";

/**
 * De regels van de import: wat is nieuw, dubbel of fout. De browser gebruikt ze voor de controle vooraf, de server
 * draait precies dezelfde code nog een keer voordat er iets wordt opgeslagen.
 */

/** Een rij zoals hij naar de server gaat: tekst per veld, nog ongecontroleerd. */
export type RawImportRow = { values: Partial<Record<ImportField, string>>; hasExtraColumns?: boolean };

export type RowErrors = Partial<Record<ImportField | "row", string>>;
export type RowPlan =
  | { status: "new"; lead: ImportRow }
  | { status: "duplicate"; lead: ImportRow; reason: string }
  | { status: "error"; errors: RowErrors };

export const DUPLICATE_IN_FILE = "Staat al eerder in dit bestand";
export const DUPLICATE_IN_CRM = "Bestaat al in het CRM";

/** Ruim boven elke veldlengte, zodat de lengtecontrole blijft werken maar één cel een verzoek niet te groot maakt. */
const MAX_CELL_LENGTH = 6_000;

export function toRawRow({ cells }: CsvRow, mapping: ColumnMapping): RawImportRow {
  const values: RawImportRow["values"] = {};
  mapping.forEach((field, column) => {
    const value = field && cells[column]?.trim();
    if (field && value) values[field] = value.slice(0, MAX_CELL_LENGTH);
  });
  const hasExtraColumns = cells.slice(mapping.length).some((cell) => cell.trim());
  return hasExtraColumns ? { values, hasExtraColumns } : { values };
}

const pad = (value: string | number) => String(value).padStart(2, "0");

/**
 * "21-12-2026", "21/12/26 14:30", "2026-12-21", ISO met tijdzone of een datumgetal van Excel. Zonder tijdzone geldt de
 * tijd in de organisatie. `null` = geen geldige datum.
 */
export function parseImportDate(value: string, timeZone: string): Date | null {
  const input = value.trim();
  if (/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/i.test(input)) {
    const date = new Date(input);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const serial = /^(\d{5})(?:[.,](\d+))?$/.exec(input);
  if (serial) {
    // Excel telt dagen vanaf 30 december 1899.
    const minutes = Math.round(Number(`${serial[1]}.${serial[2] ?? 0}`) * 1440);
    const local = new Date(Date.UTC(1899, 11, 30, 0, minutes)).toISOString().slice(0, 16);
    return fromDateTimeInput(local, timeZone);
  }
  const time = String.raw`(?:[ T,]+(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?)?`;
  const dutch = new RegExp(String.raw`^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})${time}$`).exec(input);
  const iso = new RegExp(String.raw`^(\d{4})-(\d{1,2})-(\d{1,2})${time}$`).exec(input);
  const parts = dutch ? [dutch[3], dutch[2], dutch[1], dutch[4], dutch[5]] : iso?.slice(1);
  if (!parts) return null;
  const [yearText, month, day, hour = "0", minute = "0"] = parts;
  const year = yearText.length === 2 ? `20${yearText}` : yearText;
  const calendar = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  // 31-02 bestaat niet; JavaScript zou er stilletjes 3 maart van maken.
  if (calendar.getUTCMonth() !== Number(month) - 1 || calendar.getUTCDate() !== Number(day)) return null;
  if (Number(hour) > 23 || Number(minute) > 59) return null;
  return fromDateTimeInput(`${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}`, timeZone);
}

const isField = (key: unknown): key is ImportField => IMPORT_FIELDS.includes(key as ImportField);

function checkRow(raw: RawImportRow, timeZone: string): { lead: ImportRow } | { errors: RowErrors } {
  if (raw.hasExtraColumns) {
    return { errors: { row: "Deze rij heeft meer kolommen dan er kolomnamen zijn" } };
  }
  const { receivedAt, ...values } = raw.values;
  const errors: RowErrors = {};
  const date = receivedAt?.trim() ? parseImportDate(receivedAt, timeZone) : undefined;
  if (date === null) errors.receivedAt = "Vul de datum in als dd-mm-jjjj";
  if (/^\d([.,]\d+)?E\+\d+$/i.test(values.phone?.trim() ?? "")) {
    errors.phone = "Excel heeft dit nummer afgekort. Zet de kolom in Excel op Tekst";
  }
  const parsed = importRowSchema.safeParse({ ...values, ...(date ? { receivedAt: date.toISOString() } : {}) });
  for (const issue of parsed.error?.issues ?? []) {
    const [key] = issue.path;
    errors[isField(key) ? key : "row"] ??= issue.message;
  }
  return parsed.success && Object.keys(errors).length === 0 ? { lead: parsed.data } : { errors };
}

/**
 * Beoordeelt rijen op volgorde. Van een adres dat vaker voorkomt telt alleen de eerste geldige rij; rijen zonder
 * e-mailadres zijn altijd nieuw. `existing` bevat genormaliseerde adressen.
 */
export function planRows(rows: RawImportRow[], existing: ReadonlySet<string>, timeZone: string): RowPlan[] {
  const seen = new Set<string>();
  return rows.map((raw) => {
    const result = checkRow(raw, timeZone);
    if ("errors" in result) return { status: "error", errors: result.errors };
    const { lead } = result;
    const email = lead.email && normalizeEmail(lead.email);
    if (!email) return { status: "new", lead };
    if (existing.has(email)) return { status: "duplicate", lead, reason: DUPLICATE_IN_CRM };
    if (seen.has(email)) return { status: "duplicate", lead, reason: DUPLICATE_IN_FILE };
    seen.add(email);
    return { status: "new", lead };
  });
}

/** Alle e-mailadressen uit het bestand, om op te zoeken in het CRM. */
export function emailsIn(rows: RawImportRow[]): string[] {
  const emails = rows.flatMap(({ values }) => (values.email ? normalizeEmail(values.email) : []));
  return [...new Set(emails)].filter((email) => email.length <= 254);
}

/** Verdeelt items in groepen die samen onder de limiet van een Server Action (1 MB) blijven. */
export function toBatches<T>(items: T[], maxItems: number, maxBytes = 800_000): T[][] {
  const encoder = new TextEncoder();
  const batches: T[][] = [];
  let size = Infinity;
  for (const item of items) {
    const bytes = encoder.encode(JSON.stringify(item)).length + 1;
    if (size + bytes > maxBytes || batches.at(-1)!.length >= maxItems) {
      batches.push([]);
      size = 0;
    }
    batches.at(-1)!.push(item);
    size += bytes;
  }
  return batches;
}
