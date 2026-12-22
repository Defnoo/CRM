"use client";

import { memo } from "react";
import Link from "next/link";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { SourceIcon } from "@/components/leads/source-icon";
import { useOrg } from "@/components/org/org-provider";
import { initials } from "@/components/shared/initials";
import { DueLabel } from "@/components/tasks/due-label";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import type { BoardLead } from "@/lib/board";
import type { DateString } from "@/lib/dates";
import { orgPath } from "@/lib/routes";
import { cn } from "@/lib/utils";
import type { DropData } from "./board-dnd";

type CardProps = { lead: BoardLead; today: DateString };

/** Tijdens het slepen rendert dnd-kit elke kaart opnieuw; de inhoud hoeft dan niet mee. */
const CardDetails = memo(function CardDetails({ lead, today }: CardProps) {
  return (
    <>
      {lead.company && lead.company !== lead.name && (
        <p className="truncate text-sm text-muted-foreground">{lead.company}</p>
      )}
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <SourceIcon source={lead.source} />
        <span title="In deze fase">
          <span className="sr-only">In deze fase: </span>
          {lead.daysInStage === 1 ? "1 dag" : `${lead.daysInStage} dagen`}
        </span>
        {lead.nextTask && (
          <span className="ml-auto">
            <span className="sr-only">Volgende taak: </span>
            <DueLabel task={lead.nextTask} today={today} title={lead.nextTask.title} />
          </span>
        )}
      </div>
    </>
  );
});

const OwnerAvatar = memo(function OwnerAvatar({ name }: { name: string }) {
  return (
    <Avatar size="sm" title={`Eigenaar: ${name}`}>
      <AvatarFallback aria-hidden>{initials(name)}</AvatarFallback>
      <span className="sr-only">Eigenaar: {name}</span>
    </Avatar>
  );
});

const CARD = "relative grid gap-1 rounded-lg border bg-card p-3 shadow-xs";
const TOP = "flex items-start justify-between gap-2";

export function BoardCard({ lead, today, stageId, canMove }: CardProps & { stageId: string; canMove: boolean }) {
  const { slug } = useOrg();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: lead.id,
    disabled: !canMove,
    data: { type: "card", stageId, label: lead.name } satisfies DropData,
  });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        CARD,
        "hover:border-ring has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
        canMove && "cursor-grab touch-manipulation select-none [-webkit-touch-callout:none]",
        isDragging && "opacity-40",
      )}
      {...(canMove ? listeners : {})}
    >
      <div className={TOP}>
        <Link
          ref={setActivatorNodeRef}
          href={orgPath(slug, `leads/${lead.id}`)}
          prefetch={false}
          draggable={false}
          // De link beslaat de hele kaart: klikken of Enter opent het profiel, spatie pakt de kaart op.
          className="min-w-0 font-medium break-words outline-none after:absolute after:inset-0"
          {...(canMove
            ? { "aria-roledescription": "versleepbare lead", "aria-describedby": attributes["aria-describedby"] }
            : {})}
        >
          {lead.name}
        </Link>
        <OwnerAvatar name={lead.ownerName} />
      </div>
      <CardDetails lead={lead} today={today} />
    </li>
  );
}

/** De kaart die met de aanwijzer meebeweegt. */
export function CardPreview({ lead, today }: CardProps) {
  return (
    <div aria-hidden className={cn(CARD, "cursor-grabbing shadow-lg")}>
      <div className={TOP}>
        <span className="min-w-0 font-medium break-words">{lead.name}</span>
        <OwnerAvatar name={lead.ownerName} />
      </div>
      <CardDetails lead={lead} today={today} />
    </div>
  );
}
