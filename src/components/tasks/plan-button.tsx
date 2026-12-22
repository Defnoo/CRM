"use client";

import { CalendarPlusIcon } from "lucide-react";
import { useOrg } from "@/components/org/org-provider";
import { Button } from "@/components/ui/button";
import { useTasks, type TaskLead } from "./task-provider";

/** Follow-up plannen vanuit de leadlijst. Kijkers zien een streepje. */
export function PlanButton({ lead, className }: { lead: TaskLead; className?: string }) {
  const { can } = useOrg();
  const { askFollowUp } = useTasks();
  if (!can("task", "create")) return "–";
  return (
    <Button
      variant="ghost"
      size="xs"
      className={className}
      aria-label={`Follow-up plannen voor ${lead.name}`}
      onClick={() => askFollowUp(lead)}
    >
      <CalendarPlusIcon />
      Plannen
    </Button>
  );
}
