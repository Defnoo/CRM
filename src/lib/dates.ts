import { TZDate } from "@date-fns/tz";

/** Alles staat in UTC in de database en wordt getoond in de tijdzone van de organisatie. */

const MONTHS = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
const pad = (value: number) => String(value).padStart(2, "0");

/** 21 dec 2026. Zelf opgebouwd, zodat server en browser altijd exact dezelfde tekst geven. */
export function formatDate(date: Date, timeZone: string): string {
  const local = new TZDate(date, timeZone);
  return `${local.getDate()} ${MONTHS[local.getMonth()]} ${local.getFullYear()}`;
}

/** 21 dec 2026, 14:19 */
export function formatDateTime(date: Date, timeZone: string): string {
  const local = new TZDate(date, timeZone);
  return `${formatDate(date, timeZone)}, ${pad(local.getHours())}:${pad(local.getMinutes())}`;
}

/** "zojuist", "5 minuten geleden", "2 uur geleden", "3 dagen geleden"; daarna de datum. */
export function formatRelative(date: Date, now: Date, timeZone: string): string {
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 0) return formatDateTime(date, timeZone);
  if (minutes < 1) return "zojuist";
  if (minutes < 60) return minutes === 1 ? "1 minuut geleden" : `${minutes} minuten geleden`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} uur geleden`;
  const days = Math.floor(hours / 24);
  if (days < 7) return days === 1 ? "1 dag geleden" : `${days} dagen geleden`;
  return formatDate(date, timeZone);
}

/** Waarde voor <input type="datetime-local"> in de tijdzone van de organisatie. */
export function toDateTimeInput(date: Date, timeZone: string): string {
  const local = new TZDate(date, timeZone);
  return `${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())}T${pad(local.getHours())}:${pad(local.getMinutes())}`;
}

/** Omgekeerd: de lokale tijd in de organisatie als UTC-tijdstip, of `null` bij ongeldige invoer. */
export function fromDateTimeInput(value: string, timeZone: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const date = new Date(new TZDate(year, month - 1, day, hour, minute, timeZone).getTime());
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Kalenderdatums ("2026-12-22"), zoals de vervaldatum van een taak. Bewust tekst en geen Date: een dag heeft
 * geen tijdzone. Tekst sorteert en vergelijkt ook goed (`a < b`).
 */
export type DateString = string;

const toUtc = (date: DateString) => new Date(`${date}T00:00:00Z`);
const WEEKDAYS = ["zo", "ma", "di", "wo", "do", "vr", "za"];

/** Welke dag het nu is in de organisatie. */
export function today(timeZone: string, now = new Date()): DateString {
  return toDateTimeInput(now, timeZone).slice(0, 10);
}

export function addDays(date: DateString, days: number): DateString {
  const result = toUtc(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

/** Aantal kalenderdagen van `from` tot `to`. */
export function daysBetween(from: DateString, to: DateString): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000);
}

/** De zondag van de week waarin de datum valt (week = maandag t/m zondag). */
export function endOfWeek(date: DateString): DateString {
  return addDays(date, (7 - toUtc(date).getUTCDay()) % 7);
}

/** "wo 23 dec 2026" */
export function formatDay(date: DateString): string {
  return `${WEEKDAYS[toUtc(date).getUTCDay()]} ${formatDate(toUtc(date), "UTC")}`;
}

/** "Vandaag", "Morgen", "Gisteren" of de datum. */
export function formatDayRelative(date: DateString, todayDate: DateString): string {
  if (date === todayDate) return "Vandaag";
  if (date === addDays(todayDate, 1)) return "Morgen";
  if (date === addDays(todayDate, -1)) return "Gisteren";
  return formatDay(date);
}
