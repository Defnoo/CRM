import { createLoader, parseAsInteger, parseAsStringLiteral } from "nuqs/server";
import { addDays, endOfWeek, formatDayRelative, type DateString } from "@/lib/dates";

/** Een taak zoals de UI hem krijgt. */
export type TaskItem = {
  id: string;
  title: string;
  notes: string | null;
  dueDate: DateString;
  dueTime: string | null;
  assigneeId: string;
  assigneeName: string;
  completedAt: Date | null;
  completedByName: string | null;
  lead: { id: string; name: string; company: string | null } | null;
};

export const OPEN_TASK_TABS = ["vandaag", "achterstallig", "week", "later"] as const;
export type OpenTaskTab = (typeof OPEN_TASK_TABS)[number];
export const TASK_TABS = [...OPEN_TASK_TABS, "afgerond"] as const;
export type TaskTab = (typeof TASK_TABS)[number];

export const TAB_LABELS: Record<TaskTab, string> = {
  vandaag: "Vandaag",
  achterstallig: "Achterstallig",
  week: "Deze week",
  later: "Later",
  afgerond: "Afgerond",
};

export const TASKS_STEP = 50;
export const TASKS_MAX = 1000;

/** Url-state van de takenpagina. `wie` heeft geen standaard: die hangt af van de rol. */
export const taskParsers = {
  tab: parseAsStringLiteral(TASK_TABS).withDefault("vandaag"),
  wie: parseAsStringLiteral(["mij", "iedereen"] as const),
  aantal: parseAsInteger.withDefault(TASKS_STEP),
};
export const loadTaskParams = createLoader(taskParsers);

/** Grenzen per tabblad, beide inclusief (PRD F7). Samen dekken ze elke datum precies één keer. */
export function tabRange(tab: OpenTaskTab, today: DateString): { from?: DateString; to?: DateString } {
  switch (tab) {
    case "achterstallig":
      return { to: addDays(today, -1) };
    case "vandaag":
      return { from: today, to: today };
    case "week":
      return { from: addDays(today, 1), to: endOfWeek(today) };
    case "later":
      return { from: addDays(endOfWeek(today), 1) };
  }
}

/** Snelkeuzes voor de vraag "Volgende follow-up plannen?". */
export function followUpOptions(today: DateString): { label: string; date: DateString }[] {
  return [
    { label: "Morgen", date: addDays(today, 1) },
    { label: "Over 3 dagen", date: addDays(today, 3) },
    { label: "Volgende week", date: addDays(today, 7) },
  ];
}

export const DEFAULT_TASK_TITLE = "Follow-up";

/** "Vandaag, 14:00" */
export function dueText(task: Pick<TaskItem, "dueDate" | "dueTime">, today: DateString): string {
  const day = formatDayRelative(task.dueDate, today);
  return task.dueTime ? `${day}, ${task.dueTime}` : day;
}

export type DueState = "overdue" | "today" | "future";
export function dueState(dueDate: DateString, today: DateString): DueState {
  if (dueDate < today) return "overdue";
  return dueDate === today ? "today" : "future";
}
