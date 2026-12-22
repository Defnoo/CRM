"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useOrg } from "@/components/org/org-provider";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { formatDay, formatDayRelative, today, type DateString } from "@/lib/dates";
import { DEFAULT_TASK_TITLE, followUpOptions } from "@/lib/tasks";
import { createTaskAction } from "@/server/tasks/actions";
import type { TaskLead } from "./task-provider";

/** "Volgende follow-up plannen?": één klik op een snelkeuze plant de taak voor jezelf. */
export function FollowUpPrompt({
  lead,
  onClose,
  onCustom,
}: {
  lead: TaskLead;
  onClose: () => void;
  onCustom: (title: string) => void;
}) {
  const { slug, timezone } = useOrg();
  const { run, isPending, error, fieldErrors } = useAction();
  const [title, setTitle] = useState(DEFAULT_TASK_TITLE);
  const now = today(timezone);

  function plan(dueDate: DateString) {
    run(
      () => createTaskAction(slug, { title: title.trim() || DEFAULT_TASK_TITLE, dueDate, leadId: lead.id }),
      () => {
        toast.success(`Follow-up gepland: ${formatDayRelative(dueDate, now).toLowerCase()}`);
        onClose();
      },
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        onOpenAutoFocus={(event) => {
          // Meteen op "Morgen", zodat Enter genoeg is.
          event.preventDefault();
          document.getElementById("follow-up-0")?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Volgende follow-up plannen?</DialogTitle>
          <DialogDescription>Voor {lead.name}</DialogDescription>
        </DialogHeader>
        <FormError>{error}</FormError>
        <div className="grid gap-2">
          {followUpOptions(now).map((option, index) => (
            <Button
              key={option.label}
              id={`follow-up-${index}`}
              variant="outline"
              className="justify-between"
              disabled={isPending}
              onClick={() => plan(option.date)}
            >
              {option.label}
              <span className="font-normal text-muted-foreground">{formatDay(option.date)}</span>
            </Button>
          ))}
          <Button
            variant="outline"
            className="justify-between"
            disabled={isPending}
            onClick={() => onCustom(title.trim() || DEFAULT_TASK_TITLE)}
          >
            Kies datum…
          </Button>
        </div>
        <FormField
          id="follow-up-titel"
          label="Titel van de taak"
          value={title}
          maxLength={200}
          onChange={(event) => setTitle(event.target.value)}
          error={fieldErrors.title}
        />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={isPending}>
            Overslaan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
