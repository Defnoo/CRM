import Papa from "papaparse";
import { MAX_ROWS } from "./limits";

/** Inlezen van een CSV-bestand. Draait in een Web Worker (import.worker.ts): 10.000 rijen blokkeren anders de pagina. */

export type CsvRow = {
  /** Rijnummer zoals Excel het toont; de kolomnamen staan op rij 1. */
  number: number;
  cells: string[];
};
export type CsvFile = { headers: string[]; rows: CsvRow[] };

/** Een fout in het bestand met een Nederlandse melding voor de gebruiker. */
export class CsvError extends Error {
  override name = "CsvError";
}

const startsWith = (bytes: Uint8Array, ...signature: number[]) => signature.every((byte, i) => bytes[i] === byte);

/** UTF-8 (met of zonder BOM), UTF-16 ("Unicode-tekst" van Excel) of anders Windows-1252 (gewone CSV van Excel). */
export function decodeCsv(bytes: Uint8Array): string {
  // Een .xlsx is een zipbestand en een .xls een OLE-bestand, ook als iemand de naam in .csv verandert.
  if (startsWith(bytes, 0x50, 0x4b, 0x03, 0x04) || startsWith(bytes, 0xd0, 0xcf, 0x11, 0xe0)) {
    throw new CsvError("Dit is een Excel-bestand. Kies in Excel Opslaan als → CSV en upload dat bestand.");
  }
  if (startsWith(bytes, 0xff, 0xfe)) return new TextDecoder("utf-16le").decode(bytes);
  if (startsWith(bytes, 0xfe, 0xff)) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

const DELIMITERS = [";", "\t", ",", "|"];

/** Het scheidingsteken dat het vaakst in de kolomnamen staat. In de gegevens zelf staan vaak ook komma's. */
export function detectDelimiter(text: string): string {
  const counts = new Map(DELIMITERS.map((delimiter) => [delimiter, 0]));
  let isQuoted = false;
  for (const char of text.trimStart()) {
    if (char === '"') isQuoted = !isQuoted;
    else if (!isQuoted && (char === "\n" || char === "\r")) break;
    else if (!isQuoted && counts.has(char)) counts.set(char, counts.get(char)! + 1);
  }
  return DELIMITERS.reduce((best, delimiter) => (counts.get(delimiter)! > counts.get(best)! ? delimiter : best));
}

const isFilled = (cell: string | undefined) => !!cell?.trim();

export function parseCsv(text: string): CsvFile {
  // Excel zet soms het scheidingsteken op een eigen eerste regel: "sep=;".
  const separator = /^sep=(.)\r?\n/i.exec(text);
  const body = separator ? text.slice(separator[0].length) : text;
  const { data, errors } = Papa.parse<string[]>(body, { delimiter: separator?.[1] ?? detectDelimiter(body) });

  const offset = separator ? 2 : 1;
  // Na een los aanhalingsteken smelten rijen ongemerkt samen. Dan liever niets importeren dan de helft.
  const quoteError = errors.find((error) => error.type === "Quotes");
  if (quoteError) {
    const row = (quoteError.row ?? 0) + offset;
    throw new CsvError(`Het bestand is niet te lezen: bij rij ${row} klopt een aanhalingsteken (") niet.`);
  }
  const headerIndex = data.findIndex((cells) => cells.some(isFilled));
  if (headerIndex === -1) throw new CsvError("Dit bestand is leeg.");

  const rows = data
    .map((cells, index) => ({ number: index + offset, cells }))
    .filter(({ cells }, index) => index > headerIndex && cells.some(isFilled));
  if (rows.length === 0) throw new CsvError("Dit bestand heeft alleen kolomnamen en geen rijen.");
  if (rows.length > MAX_ROWS) {
    const count = rows.length.toLocaleString("nl-NL");
    throw new CsvError(`Dit bestand heeft ${count} rijen. Splits het in delen van maximaal 10.000 rijen.`);
  }

  const headers = data[headerIndex].map((header, index) => header.trim() || `Kolom ${index + 1}`);
  // Lege kolommen achteraan horen niet bij de tabel (Excel schrijft soms ";;;" achter elke regel).
  while (headers.length > 1) {
    const last = headers.length - 1;
    if (isFilled(data[headerIndex][last]) || rows.some(({ cells }) => isFilled(cells[last]))) break;
    headers.pop();
  }
  return { headers, rows };
}

export function readCsv(bytes: Uint8Array): CsvFile {
  // Nultekens weigert Postgres; ze horen in geen enkel tekstveld.
  return parseCsv(decodeCsv(bytes).replaceAll("\u0000", ""));
}
