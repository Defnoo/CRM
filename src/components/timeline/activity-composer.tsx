"use client";

import { useState, type FormEvent } from "react";
import { ClockIcon } from "lucide-react";
import { toast } from "sonner";
import { useOrg } from "@/components/org/org-provider";
import { FormError } from "@/components/shared/form-error";
import { useTasks, type TaskLead } from "@/components/tasks/task-provider";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import { fromDateTimeInput, toDateTimeInput } from "@/lib/dates";
import {
  ACTIVITY_LABELS,
  CALL_OUTCOMES,
  CONTACT_TYPES,
  OUTCOME_LABELS,
  type CallOutcome,
  type ContactType,
} from "@/lib/leads";
import { createActivityAction } from "@/server/activities/actions";
import { ActivityIcon } from "./activity-icon";

export const COMPOSER_ID = "contactmoment-tekst";

/** Uitkomst van een telefoontje; nogmaals klikken haalt de keuze weg. */
export function OutcomePicker({
  value,
  onChange,
}: {
  value: CallOutcome | null;
  onChange: (value: CallOutcome | null) => void;
}) {
  return (
    <div role="group" aria-label="Uitkomst" className="flex flex-wrap gap-1">
      {CALL_OUTCOMES.map((outcome) => (
        <Button
          key={outcome}
          type="button"
          size="xs"
          variant={value === outcome ? "secondary" : "ghost"}
          aria-pressed={value === outcome}
          onClick={() => onChange(value === outcome ? null : outcome)}
        >
          {OUTCOME_LABELS[outcome]}
        </Button>
      ))}
    </div>
  );
}

export function ActivityComposer({ lead }: { lead: TaskLead }) {
  const { slug, timezone, can } = useOrg();
  const { askFollowUp } = useTasks();
  const { run, isPending, error, fieldErrors } = useAction();
  const [type, setType] = useState<ContactType>("NOTE");
  const [body, setBody] = useState("");
  const [outcome, setOutcome] = useState<CallOutcome | null>(null);
  const [isInternal, setIsInternal] = useState(false);
  const [occurredAt, setOccurredAt] = useState<string>(); // alleen bij achteraf loggen

  function save() {
    if (isPending) return;
    const date = occurredAt ? fromDateTimeInput(occurredAt, timezone) : null;
    run(
      () =>
        createActivityAction(slug, {
          leadId: lead.id,
          type,
          body,
          outcome: type === "CALL" ? outcome : null,
          isInternal: type === "NOTE" && isInternal,
          ...(date ? { occurredAt: date.toISOString() } : {}),
        }),
      () => {
        setBody("");
        setOutcome(null);
        setIsInternal(false);
        setOccurredAt(undefined);
        toast.success(type === "NOTE" ? "Notitie toegevoegd" : "Contactmoment toegevoegd");
        askFollowUp(lead);
      },
    );
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    save();
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-3 rounded-lg border p-3">
      <div role="group" aria-label="Type contactmoment" className="flex flex-wrap gap-1">
        {CONTACT_TYPES.map((option) => (
          <Button
            key={option}
            type="button"
            size="sm"
            variant={type === option ? "secondary" : "ghost"}
            aria-pressed={type === option}
            onClick={() => {
              setType(option);
              document.getElementById(COMPOSER_ID)?.focus();
            }}
          >
            <ActivityIcon type={option} />
            {ACTIVITY_LABELS[option]}
          </Button>
        ))}
      </div>
      {type === "CALL" && <OutcomePicker value={outcome} onChange={setOutcome} />}
      <Textarea
        id={COMPOSER_ID}
        aria-label="Tekst van het contactmoment"
        placeholder={type === "NOTE" ? "Typ een notitie…" : "Wat is er besproken? (mag leeg blijven)"}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          // Enter = opslaan, Shift+Enter = nieuwe regel. Niet tijdens het samenstellen van een teken.
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          save();
        }}
      />
      <FormError>{Object.values(fieldErrors)[0] ?? error}</FormError>
      <div className="flex flex-wrap items-center gap-3">
        {occurredAt === undefined ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setOccurredAt(toDateTimeInput(new Date(), timezone))}
          >
            <ClockIcon />
            Ander tijdstip
          </Button>
        ) : (
          <Input
            type="datetime-local"
            aria-label="Tijdstip"
            className="w-auto"
            value={occurredAt}
            onChange={(event) => setOccurredAt(event.target.value)}
          />
        )}
        {type === "NOTE" && can("internalNote", "create") && (
          <Label className="font-normal">
            <Checkbox checked={isInternal} onCheckedChange={(checked) => setIsInternal(checked === true)} />
            Interne notitie (klant ziet dit niet)
          </Label>
        )}
        <Button type="submit" size="sm" className="ml-auto" disabled={isPending}>
          {isPending ? "Bezig…" : "Toevoegen"}
        </Button>
      </div>
    </form>
  );
}
