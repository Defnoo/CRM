import type { DateString } from "@/lib/dates";
import { dueState, dueText, type TaskItem } from "@/lib/tasks";
import { cn } from "@/lib/utils";

const COLORS = {
  overdue: "font-medium text-destructive",
  today: "font-medium text-orange-700",
  future: "text-muted-foreground",
};

/** Vervaldatum: rood als die te laat is, oranje als die vandaag is. "Te laat" staat er ook als tekst bij. */
export function DueLabel({
  task,
  today,
  title,
}: {
  task: Pick<TaskItem, "dueDate" | "dueTime">;
  today: DateString;
  title?: string;
}) {
  const state = dueState(task.dueDate, today);
  return (
    <span className={cn("text-sm", COLORS[state])} title={title}>
      {dueText(task, today)}
      {state === "overdue" && <span className="sr-only"> (te laat)</span>}
    </span>
  );
}
