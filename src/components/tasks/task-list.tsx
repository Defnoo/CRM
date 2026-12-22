"use client";

import { useTransition } from "react";
import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { useQueryStates } from "nuqs";
import { useOrg } from "@/components/org/org-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { DateString } from "@/lib/dates";
import { orgPath } from "@/lib/routes";
import { TAB_LABELS, TASK_TABS, TASKS_STEP, taskParsers, type OpenTaskTab, type TaskItem } from "@/lib/tasks";
import { cn } from "@/lib/utils";
import { useTasks } from "./task-provider";
import { TaskRow } from "./task-row";

const EMPTY_TEXT = {
  vandaag: "Niets gepland voor vandaag",
  achterstallig: "Niets achterstallig. Goed bezig!",
  week: "Verder niets gepland deze week",
  later: "Niets gepland na deze week",
  afgerond: "Nog geen afgeronde taken",
};

/** Op een smal scherm past niet elk tabblad: schuif het actieve in beeld. */
const reveal = (element: HTMLElement | null) => element?.scrollIntoView({ block: "nearest", inline: "center" });

export function TaskList({
  tasks,
  counts,
  today,
  hasMore,
  leadsWithoutNextStep,
  onlyMine,
}: {
  tasks: TaskItem[];
  counts: Record<OpenTaskTab, number>;
  today: DateString;
  hasMore: boolean;
  leadsWithoutNextStep: number;
  onlyMine: boolean;
}) {
  const { slug, user, can } = useOrg();
  const { newTask } = useTasks();
  const [isPending, startTransition] = useTransition();
  const [{ tab, aantal }, setParams] = useQueryStates(taskParsers, { shallow: false, startTransition });
  const canBeAssigned = can("task", "create");
  const leadsHref = `${orgPath(slug, "leads")}?stap=geen${onlyMine ? `&eigenaar=${user.id}` : ""}`;

  return (
    <div className="grid max-w-3xl gap-4" aria-busy={isPending}>
      <div className="flex flex-wrap items-center gap-2">
        {canBeAssigned && (
          <div role="group" aria-label="Van wie" className="flex gap-1">
            {([true, false] as const).map((mine) => (
              <Button
                key={String(mine)}
                variant={onlyMine === mine ? "secondary" : "ghost"}
                size="sm"
                aria-pressed={onlyMine === mine}
                onClick={() => setParams({ wie: mine ? "mij" : "iedereen", aantal: null })}
              >
                {mine ? "Mijn taken" : "Iedereen"}
              </Button>
            ))}
          </div>
        )}
        {canBeAssigned && (
          <Button variant="outline" size="sm" className="ml-auto" onClick={() => newTask()}>
            <PlusIcon />
            Nieuwe taak
          </Button>
        )}
      </div>

      <nav aria-label="Periode" className="flex gap-1 overflow-x-auto border-b">
        {TASK_TABS.map((option) => {
          const count = option === "afgerond" ? 0 : counts[option];
          return (
            <button
              key={option}
              type="button"
              ref={tab === option ? reveal : undefined}
              aria-current={tab === option ? "page" : undefined}
              onClick={() => setParams({ tab: option, aantal: null })}
              className={cn(
                "flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm outline-none focus-visible:bg-muted",
                tab === option
                  ? "border-foreground font-medium"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {TAB_LABELS[option]}
              {count > 0 && <Badge variant={option === "achterstallig" ? "destructive" : "secondary"}>{count}</Badge>}
            </button>
          );
        })}
      </nav>

      {tasks.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{EMPTY_TEXT[tab]}</p>
      ) : (
        <ul aria-label="Taken" className="divide-y">
          {tasks.map((task) => (
            <TaskRow key={task.id} task={task} today={today} showLead showAssignee={!onlyMine} />
          ))}
        </ul>
      )}
      {hasMore && (
        <Button
          variant="outline"
          size="sm"
          className="justify-self-center"
          disabled={isPending}
          onClick={() => setParams({ aantal: aantal + TASKS_STEP })}
        >
          {isPending ? "Laden…" : "Meer laden"}
        </Button>
      )}

      {leadsWithoutNextStep > 0 && (
        <p className="rounded-lg border border-dashed p-3 text-sm">
          <Link href={leadsHref} className="font-medium underline underline-offset-4">
            {leadsWithoutNextStep === 1
              ? "1 open lead zonder volgende stap"
              : `${leadsWithoutNextStep} open leads zonder volgende stap`}
          </Link>
          <span className="text-muted-foreground"> · er staat geen taak voor gepland</span>
        </p>
      )}
    </div>
  );
}
