const quote = (cell: string) => (/[";\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell);

/** CSV die Nederlandse Excel meteen goed opent: puntkomma's en UTF-8 met BOM. */
export function writeCsv(rows: string[][]): string {
  return "\uFEFF" + rows.map((cells) => cells.map(quote).join(";")).join("\r\n") + "\r\n";
}
