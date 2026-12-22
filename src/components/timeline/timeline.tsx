"use client";

import { useState, useTransition, type FormEvent } from "react";
import { LockIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { useQueryStates } from "nuqs";
import { toast } from "sonner";
import { useOrg } from "@/components/org/org-provider";
import { FormError } from "@/components/shared/form-error";
import { OptionSelect } from "@/components/shared/select-field";
import type { TaskLead } from "@/components/tasks/task-provider";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import { formatDateTime, formatRelative, fromDateTimeInput, toDateTimeInput } from "@/lib/dates";
import {
  ACTIVITY_LABELS,
  OUTCOME_LABELS,
  systemText,
  type ActivityType,
  type CallOutcome,
  type SystemMetadata,
} from "@/lib/leads";
import { ACTIVITY_TYPES, TIMELINE_STEP, timelineParsers } from "@/lib/timeline-params";
import { deleteActivityAction, updateActivityAction } from "@/server/activities/actions";
import { ActivityComposer, OutcomePicker } from "./activity-composer";
import { ActivityIcon } from "./activity-icon";

export type TimelineItemData = {
  id: string;
  type: ActivityType;
  body: string | null;
  outcome: CallOutcome | null;
  occurredAt: Date;
  isInternal: boolean;
  authorName: string | null;
  system: SystemMetadata | null;
  canEdit: boolean;
};

const ALL = "ALLES";
const FILTER_OPTIONS = [
  { value: ALL, label: "Alles" },
  ...ACTIVITY_TYPES.map((value) => ({ value, label: ACTIVITY_LABELS[value] })),
];

export function Timeline({
  lead,
  items,
  hasMore,
  now,
}: {
  lead: TaskLead;
  items: TimelineItemData[];
  hasMore: boolean;
  now: Date;
}) {
  const { can } = useOrg();
  const [isPending, startTransition] = useTransition();
  const [params, setParams] = useQueryStates(timelineParsers, { shallow: false, scroll: false, startTransition });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tijdlijn</CardTitle>
        <CardAction>
          <OptionSelect
            aria-label="Tijdlijn filteren"
            value={params.tijdlijn ?? ALL}
            onChange={(value) => setParams({ tijdlijn: value === ALL ? null : (value as ActivityType), aantal: null })}
            options={FILTER_OPTIONS}
          />
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-4">
        {can("activity", "create") && <ActivityComposer lead={lead} />}
        {items.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">Niets gevonden voor dit filter</p>
        ) : (
          <ol aria-label="Tijdlijn" className="grid gap-4">
            {items.map((item) => (
              <TimelineItem key={item.id} item={item} now={now} />
            ))}
          </ol>
        )}
        {hasMore && (
          <Button
            variant="outline"
            size="sm"
            className="justify-self-center"
            disabled={isPending}
            onClick={() => setParams({ aantal: params.aantal + TIMELINE_STEP })}
          >
            {isPending ? "Laden…" : "Meer laden"}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function TimelineItem({ item, now }: { item: TimelineItemData; now: Date }) {
  const { slug, timezone } = useOrg();
  const [mode, setMode] = useState<"view" | "edit" | "delete">("view");
  const { run, reset, isPending, error } = useAction();
  const label = ACTIVITY_LABELS[item.type];

  function close() {
    setMode("view");
    reset();
  }

  return (
    <li className="flex gap-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <ActivityIcon type={item.type} />
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={item.system ? "" : "font-medium"}>{item.system ? systemText(item.system) : label}</span>
          {item.outcome && <Badge variant="outline">{OUTCOME_LABELS[item.outcome]}</Badge>}
          {item.isInternal && (
            <Badge className="bg-amber-100 text-amber-900">
              <LockIcon />
              Intern
            </Badge>
          )}
          {item.canEdit && mode === "view" && (
            <span className="ml-auto flex">
              <Button variant="ghost" size="icon-xs" aria-label={`${label} bewerken`} onClick={() => setMode("edit")}>
                <PencilIcon />
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={`${label} verwijderen`}
                onClick={() => setMode("delete")}
              >
                <Trash2Icon />
              </Button>
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          <time dateTime={item.occurredAt.toISOString()} title={formatDateTime(item.occurredAt, timezone)}>
            {formatRelative(item.occurredAt, now, timezone)}
          </time>
          {item.authorName && ` · ${item.authorName}`}
        </p>
        {mode === "edit" ? (
          <EditActivityForm item={item} onClose={close} />
        ) : (
          item.body && <p className="mt-1 break-words whitespace-pre-wrap">{item.body}</p>
        )}
      </div>
      {mode === "delete" && (
        <AlertDialog open onOpenChange={(open) => !open && close()}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{label} verwijderen?</AlertDialogTitle>
              <AlertDialogDescription>Dit kun je niet ongedaan maken.</AlertDialogDescription>
            </AlertDialogHeader>
            <FormError>{error}</FormError>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isPending}>Annuleren</AlertDialogCancel>
              <Button
                variant="destructive"
                disabled={isPending}
                onClick={() =>
                  run(
                    () => deleteActivityAction(slug, { activityId: item.id }),
                    () => toast.success(`${label} verwijderd`),
                  )
                }
              >
                {isPending ? "Bezig…" : "Verwijderen"}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </li>
  );
}

function EditActivityForm({ item, onClose }: { item: TimelineItemData; onClose: () => void }) {
  const { slug, timezone } = useOrg();
  const { run, isPending, error, fieldErrors } = useAction();
  const [body, setBody] = useState(item.body ?? "");
  const [outcome, setOutcome] = useState(item.outcome);
  const [initialTime] = useState(() => toDateTimeInput(item.occurredAt, timezone));
  const [time, setTime] = useState(initialTime);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    // Ongewijzigd: het exacte tijdstip behouden, want het invoerveld kent geen seconden.
    const occurredAt = time === initialTime ? item.occurredAt : fromDateTimeInput(time, timezone);
    run(
      () =>
        updateActivityAction(slug, {
          activityId: item.id,
          body,
          outcome,
          occurredAt: occurredAt?.toISOString() ?? "",
        }),
      () => {
        toast.success("Opgeslagen");
        onClose();
      },
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mt-2 grid gap-2">
      {item.type === "CALL" && <OutcomePicker value={outcome} onChange={setOutcome} />}
      <Textarea aria-label="Tekst bewerken" value={body} onChange={(event) => setBody(event.target.value)} autoFocus />
      <Input
        type="datetime-local"
        aria-label="Tijdstip bewerken"
        className="w-auto justify-self-start"
        value={time}
        onChange={(event) => setTime(event.target.value)}
      />
      <FormError>{Object.values(fieldErrors)[0] ?? error}</FormError>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={isPending}>
          {isPending ? "Bezig…" : "Opslaan"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose} disabled={isPending}>
          Annuleren
        </Button>
      </div>
    </form>
  );
}
