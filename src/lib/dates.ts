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

/** De maandag van de week waarin de datum valt. */
export function startOfWeek(date: DateString): DateString {
  return addDays(endOfWeek(date), -6);
}

export function startOfMonth(date: DateString): DateString {
  return `${date.slice(0, 7)}-01`;
}

/** Dezelfde dag een aantal maanden verder; bestaat die niet (31 februari), dan de laatste dag van die maand. */
export function addMonths(date: DateString, months: number): DateString {
  const result = toUtc(startOfMonth(date));
  result.setUTCMonth(result.getUTCMonth() + months);
  const firstDay = result.toISOString().slice(0, 10);
  result.setUTCMonth(result.getUTCMonth() + 1);
  const lastDay = addDays(result.toISOString().slice(0, 10), -1);
  return `${firstDay.slice(0, 8)}${pad(Math.min(Number(date.slice(8)), Number(lastDay.slice(8))))}`;
}

/** Het tijdstip waarop een dag begint in de organisatie. */
export function startOfDay(date: DateString, timeZone: string): Date {
  return fromDateTimeInput(`${date}T00:00`, timeZone)!;
}

/** "1 t/m 22 dec", "23 nov t/m 22 dec" of "22 dec"; met jaartallen als die verschillen. */
export function formatDayRange(from: DateString, to: DateString): string {
  const [[fromYear, fromMonth, fromDay], [toYear, toMonth, toDay]] = [from, to].map((date) =>
    formatDate(toUtc(date), "UTC").split(" ").reverse(),
  );
  const end = `${toDay} ${toMonth}`;
  if (fromYear !== toYear) return `${fromDay} ${fromMonth} ${fromYear} t/m ${end} ${toYear}`;
  if (from === to) return end;
  return fromMonth === toMonth ? `${fromDay} t/m ${end}` : `${fromDay} ${fromMonth} t/m ${end}`;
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
