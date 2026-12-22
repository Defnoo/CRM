"use client";

import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ChevronsLeftRightIcon, ChevronsRightLeftIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CLOSED_DAYS, type BoardColumn as Column } from "@/lib/board";
import type { DateString } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { BoardCard } from "./board-card";
import type { DropData } from "./board-dnd";

export function BoardColumn({
  column,
  today,
  canMove,
  isCollapsed,
  onToggle,
  onLoadMore,
  isLoading,
}: {
  column: Column;
  today: DateString;
  canMove: boolean;
  isCollapsed: boolean;
  /** Ontbreekt bij kolommen die niet in te klappen zijn. */
  onToggle?: () => void;
  onLoadMore: () => void;
  isLoading: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: column.id,
    disabled: !canMove,
    data: { type: "column", stageId: column.id, label: column.name } satisfies DropData,
  });
  const headingId = `fase-${column.id}`;
  const dot = <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: column.color }} />;

  if (isCollapsed) {
    return (
      <section
        ref={setNodeRef}
        aria-labelledby={headingId}
        className={cn("flex shrink-0 snap-center flex-col rounded-xl bg-muted/60", isOver && "ring-2 ring-ring")}
      >
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={false}
          aria-label={`${column.name} uitklappen`}
          className="flex flex-1 flex-col items-center gap-3 rounded-xl px-2.5 py-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ChevronsLeftRightIcon className="size-4 text-muted-foreground" />
          {dot}
          <span id={headingId} className="font-medium [writing-mode:vertical-rl]">
            {column.name}
          </span>
          <span className="text-muted-foreground tabular-nums">{column.total}</span>
        </button>
      </section>
    );
  }

  return (
    <section
      ref={setNodeRef}
      aria-labelledby={headingId}
      className={cn(
        "flex w-[calc(100vw-3rem)] shrink-0 snap-center flex-col rounded-xl bg-muted/60 sm:w-72",
        isOver && "ring-2 ring-ring",
      )}
    >
      <header className="flex h-11 shrink-0 items-center gap-2 px-3">
        {dot}
        <h2 id={headingId} className="truncate text-sm font-medium">
          {column.name}
        </h2>
        <span className="text-sm text-muted-foreground tabular-nums" aria-label={`${column.total} leads`}>
          {column.total}
        </span>
        {column.type !== "OPEN" && (
          <span className="ml-auto text-xs whitespace-nowrap text-muted-foreground">laatste {CLOSED_DAYS} dagen</span>
        )}
        {onToggle && (
          <Button
            variant="ghost"
            size="icon-xs"
            aria-expanded
            aria-label={`${column.name} inklappen`}
            onClick={onToggle}
          >
            <ChevronsRightLeftIcon />
          </Button>
        )}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2 max-md:pb-16">
        <SortableContext items={column.leads.map((lead) => lead.id)} strategy={verticalListSortingStrategy}>
          <ul aria-labelledby={headingId} className="grid gap-2">
            {column.leads.map((lead) => (
              <BoardCard key={lead.id} lead={lead} today={today} stageId={column.id} canMove={canMove} />
            ))}
          </ul>
        </SortableContext>
        {column.leads.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Geen leads</p>}
        {column.total > column.leads.length && (
          <Button variant="ghost" size="sm" className="mt-2 w-full" disabled={isLoading} onClick={onLoadMore}>
            {isLoading ? "Laden…" : `Meer laden (nog ${column.total - column.leads.length})`}
          </Button>
        )}
      </div>
    </section>
  );
}
