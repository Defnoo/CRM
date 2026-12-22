"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useOrg } from "@/components/org/org-provider";
import { today } from "@/lib/dates";
import { DEFAULT_TASK_TITLE, type TaskItem } from "@/lib/tasks";
import { completeTaskAction, reopenTaskAction } from "@/server/tasks/actions";
import { FollowUpPrompt } from "./follow-up-prompt";
import { TaskDialog, type TaskDraft } from "./task-dialog";

export type TaskLead = { id: string; name: string; company: string | null };

type TaskActions = {
  /** "Volgende follow-up plannen?" */
  askFollowUp: (lead: TaskLead) => void;
  newTask: (lead?: TaskLead) => void;
  editTask: (task: TaskItem) => void;
  /** Vinkt af, met "Ongedaan maken", en vraagt daarna naar de volgende stap. Geeft terug of het gelukt is. */
  completeTask: (task: TaskItem) => Promise<boolean>;
  reopenTask: (task: TaskItem) => Promise<boolean>;
};

const TaskContext = createContext<TaskActions | null>(null);
const FAILED = "Dat is niet gelukt. Probeer het opnieuw.";

/**
 * De dialogen voor taken, één keer per organisatie. Ze horen niet bij een rij of kaart: een afgevinkte taak
 * verdwijnt meteen uit de lijst, terwijl de vraag naar de volgende stap dan juist moet verschijnen.
 */
export function TaskProvider({ children }: { children: ReactNode }) {
  const { slug, timezone, user } = useOrg();
  const [draft, setDraft] = useState<TaskDraft>();
  const [followUpLead, setFollowUpLead] = useState<TaskLead>();

  const emptyDraft = (lead?: TaskLead): TaskDraft => ({
    title: lead ? DEFAULT_TASK_TITLE : "",
    dueDate: today(timezone),
    dueTime: "",
    assigneeId: user.id,
    lead: lead ?? null,
    notes: "",
  });

  async function setCompleted(task: TaskItem, isCompleted: boolean): Promise<boolean> {
    const action = isCompleted ? completeTaskAction : reopenTaskAction;
    const result = await action(slug, { taskId: task.id }).catch(() => null);
    if (!result?.ok) toast.error(result?.error ?? FAILED);
    return !!result?.ok;
  }

  const actions: TaskActions = {
    askFollowUp: setFollowUpLead,
    newTask: (lead) => setDraft(emptyDraft(lead)),
    editTask: ({ id, title, dueDate, dueTime, assigneeId, lead, notes }) =>
      setDraft({ id, title, dueDate, dueTime: dueTime ?? "", assigneeId, lead, notes: notes ?? "" }),
    reopenTask: async (task) => {
      const ok = await setCompleted(task, false);
      if (ok) toast.success("Taak staat weer open");
      return ok;
    },
    completeTask: async (task) => {
      if (!(await setCompleted(task, true))) return false;
      toast.success("Taak afgerond", {
        duration: 10_000,
        action: {
          label: "Ongedaan maken",
          onClick: () => {
            setFollowUpLead(undefined);
            void actions.reopenTask(task);
          },
        },
      });
      if (task.lead) setFollowUpLead(task.lead);
      return true;
    },
  };

  return (
    <TaskContext value={actions}>
      {children}
      {followUpLead && (
        <FollowUpPrompt
          key={followUpLead.id}
          lead={followUpLead}
          onClose={() => setFollowUpLead(undefined)}
          onCustom={(title) => {
            setFollowUpLead(undefined);
            setDraft({ ...emptyDraft(followUpLead), title });
          }}
        />
      )}
      {draft && <TaskDialog key={draft.id ?? "nieuw"} draft={draft} onClose={() => setDraft(undefined)} />}
    </TaskContext>
  );
}

export function useTasks(): TaskActions {
  const value = useContext(TaskContext);
  if (!value) throw new Error("useTasks hoort binnen een TaskProvider.");
  return value;
}
