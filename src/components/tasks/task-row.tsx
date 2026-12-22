"use client";

import { useState } from "react";
import Link from "next/link";
import { useOrg } from "@/components/org/org-provider";
import { Checkbox } from "@/components/ui/checkbox";
import { formatDateTime, type DateString } from "@/lib/dates";
import { orgPath } from "@/lib/routes";
import type { TaskItem } from "@/lib/tasks";
import { DueLabel } from "./due-label";
import { useTasks } from "./task-provider";

/** Eén taak met vinkje. Klik op de titel om te bewerken, op de lead om het profiel te openen. */
export function TaskRow({
  task,
  today,
  showLead = false,
  showAssignee = false,
}: {
  task: TaskItem;
  today: DateString;
  showLead?: boolean;
  showAssignee?: boolean;
}) {
  const { slug, timezone, can } = useOrg();
  const { completeTask, reopenTask, editTask } = useTasks();
  const [isPending, setIsPending] = useState(false);
  const canUpdate = can("task", "update");
  const isDone = task.completedAt !== null;

  async function toggle() {
    setIsPending(true);
    const ok = await (isDone ? reopenTask(task) : completeTask(task));
    // Gelukt: het vinkje blijft staan tot de ververste lijst de taak weghaalt.
    if (!ok) setIsPending(false);
  }

  return (
    <li className="flex items-start gap-3 py-2.5">
      <Checkbox
        className="mt-0.5"
        aria-label={isDone ? `${task.title} heropenen` : `${task.title} afvinken`}
        checked={isDone !== isPending}
        disabled={!canUpdate || isPending}
        onCheckedChange={() => void toggle()}
      />
      <div className="min-w-0 flex-1">
        {canUpdate ? (
          <button
            type="button"
            className="max-w-full rounded-sm text-left text-sm font-medium break-words hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => editTask(task)}
          >
            {task.title}
          </button>
        ) : (
          <p className="text-sm font-medium break-words">{task.title}</p>
        )}
        {showLead && task.lead && (
          <p className="truncate text-sm">
            <Link href={orgPath(slug, `leads/${task.lead.id}`)} prefetch={false} className="hover:underline">
              {task.lead.name}
            </Link>
            {task.lead.company && task.lead.company !== task.lead.name && (
              <span className="text-muted-foreground"> · {task.lead.company}</span>
            )}
          </p>
        )}
        {task.notes && <p className="line-clamp-2 text-sm whitespace-pre-wrap text-muted-foreground">{task.notes}</p>}
      </div>
      <div className="grid shrink-0 justify-items-end text-sm">
        {task.completedAt ? (
          <span className="text-muted-foreground">{formatDateTime(task.completedAt, timezone)}</span>
        ) : (
          <DueLabel task={task} today={today} />
        )}
        {(showAssignee || isDone) && (
          <span className="text-muted-foreground">{isDone ? task.completedByName : task.assigneeName}</span>
        )}
      </div>
    </li>
  );
}
