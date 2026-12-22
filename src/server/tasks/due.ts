import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { DateString } from "@/lib/dates";

/** Prisma geeft DATE en TIME als Date in UTC; de rest van de code werkt met "2026-12-22" en "14:00". */
export const toDbDate = (date: DateString) => new Date(`${date}T00:00:00Z`);
export const toDbTime = (time: string) => new Date(`1970-01-01T${time}:00Z`);
export const fromDbDate = (date: Date): DateString => date.toISOString().slice(0, 10);
export const fromDbTime = (time: Date | null) => time && time.toISOString().slice(11, 16);

/** Taken van een verwijderde lead doen niet mee, tot de lead is hersteld. */
export const visibleTasks = {
  OR: [{ leadId: null }, { lead: { deletedAt: null } }],
} satisfies Prisma.TaskWhereInput;
