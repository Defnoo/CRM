"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useOrg } from "@/components/org/org-provider";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
import { SelectField } from "@/components/shared/select-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import type { DateString } from "@/lib/dates";
import { createTaskAction, deleteTaskAction, updateTaskAction } from "@/server/tasks/actions";
import { LeadPicker } from "./lead-picker";
import type { TaskLead } from "./task-provider";

export type TaskDraft = {
  /** Ontbreekt bij een nieuwe taak. */
  id?: string;
  title: string;
  dueDate: DateString;
  dueTime: string;
  assigneeId: string;
  lead: TaskLead | null;
  notes: string;
};

export function TaskDialog({ draft, onClose }: { draft: TaskDraft; onClose: () => void }) {
  const { slug, options, can } = useOrg();
  const { run, isPending, error, fieldErrors } = useAction();
  const [values, setValues] = useState(draft);
  const [confirmsDelete, setConfirmsDelete] = useState(false);
  const change = (patch: Partial<TaskDraft>) => setValues({ ...values, ...patch });
  const taskId = draft.id;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const { lead, id: _id, ...fields } = values;
    const input = { ...fields, leadId: lead?.id ?? null };
    const done = (message: string) => () => {
      toast.success(message);
      onClose();
    };
    if (taskId) run(() => updateTaskAction(slug, { taskId, ...input }), done("Taak opgeslagen"));
    else run(() => createTaskAction(slug, input), done("Taak toegevoegd"));
  }

  function remove() {
    if (!taskId) return;
    if (!confirmsDelete) {
      setConfirmsDelete(true);
      return;
    }
    run(
      () => deleteTaskAction(slug, { taskId }),
      () => {
        toast.success("Taak verwijderd");
        onClose();
      },
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-md">
        <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{taskId ? "Taak bewerken" : "Nieuwe taak"}</DialogTitle>
            <DialogDescription className="sr-only">Titel, datum en voor wie de taak is.</DialogDescription>
          </DialogHeader>
          <FormError>{error}</FormError>
          <FormField
            id="taak-titel"
            label="Titel"
            autoFocus
            autoComplete="off"
            maxLength={200}
            value={values.title}
            onChange={(event) => change({ title: event.target.value })}
            error={fieldErrors.title}
          />
          <div className="grid grid-cols-2 items-start gap-4">
            <FormField
              id="taak-datum"
              label="Datum"
              type="date"
              value={values.dueDate}
              onChange={(event) => change({ dueDate: event.target.value })}
              error={fieldErrors.dueDate}
            />
            <FormField
              id="taak-tijd"
              label="Tijd (optioneel)"
              type="time"
              value={values.dueTime}
              onChange={(event) => change({ dueTime: event.target.value })}
              error={fieldErrors.dueTime}
            />
          </div>
          <SelectField
            id="taak-toegewezen"
            label="Voor wie"
            value={values.assigneeId}
            onChange={(assigneeId) => change({ assigneeId })}
            options={options.owners.map((owner) => ({ value: owner.id, label: owner.name }))}
            error={fieldErrors.assigneeId}
          />
          <Field data-invalid={fieldErrors.leadId ? true : undefined}>
            <FieldLabel htmlFor="taak-lead">Lead (optioneel)</FieldLabel>
            <LeadPicker id="taak-lead" value={values.lead} onChange={(lead) => change({ lead })} />
            {fieldErrors.leadId && <FieldError>{fieldErrors.leadId}</FieldError>}
          </Field>
          <Field data-invalid={fieldErrors.notes ? true : undefined}>
            <FieldLabel htmlFor="taak-notitie">Notitie (optioneel)</FieldLabel>
            <Textarea
              id="taak-notitie"
              value={values.notes}
              onChange={(event) => change({ notes: event.target.value })}
            />
            {fieldErrors.notes && <FieldError>{fieldErrors.notes}</FieldError>}
          </Field>
          <DialogFooter className="sticky -bottom-4 bg-muted">
            {taskId && can("task", "delete") && (
              <Button type="button" variant="destructive" className="sm:mr-auto" disabled={isPending} onClick={remove}>
                {confirmsDelete ? "Definitief verwijderen" : "Verwijderen"}
              </Button>
            )}
            <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
              Annuleren
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Bezig…" : "Opslaan"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
