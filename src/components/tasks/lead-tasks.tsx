"use client";

import { PlusIcon } from "lucide-react";
import { useOrg } from "@/components/org/org-provider";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { DateString } from "@/lib/dates";
import type { TaskItem } from "@/lib/tasks";
import { useTasks, type TaskLead } from "./task-provider";
import { TaskRow } from "./task-row";

export function LeadTasks({ lead, tasks, today }: { lead: TaskLead; tasks: TaskItem[]; today: DateString }) {
  const { can } = useOrg();
  const { newTask } = useTasks();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Open taken</CardTitle>
        {can("task", "create") && (
          <CardAction>
            <Button variant="ghost" size="sm" aria-label="Taak toevoegen" onClick={() => newTask(lead)}>
              <PlusIcon />
              Taak
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {tasks.length === 0 ? (
          <p className="text-sm text-muted-foreground">Geen volgende stap gepland</p>
        ) : (
          <ul aria-label="Open taken" className="-my-2.5 divide-y">
            {tasks.map((task) => (
              <TaskRow key={task.id} task={task} today={today} showAssignee />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
