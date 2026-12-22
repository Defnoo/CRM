"use client";

import { startTransition, useOptimistic, useState, useTransition } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardCode,
  KeyboardSensor,
  MeasuringStrategy,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
} from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import { useQueryStates } from "nuqs";
import { useOrg } from "@/components/org/org-provider";
import { useStageChange } from "@/hooks/use-stage-change";
import { useStoredList } from "@/hooks/use-stored-list";
import {
  BOARD_STEP,
  boardParsers,
  columnLimit,
  columnOf,
  moveCard,
  neighbours,
  type BoardColumn as Column,
} from "@/lib/board";
import type { DateString } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { CardPreview } from "./board-card";
import { BoardColumn } from "./board-column";
import { boardAnnouncements, boardCollision, boardKeyboardCoordinates, dropData, KEYBOARD_HELP } from "./board-dnd";

const KEYBOARD_CODES = {
  start: [KeyboardCode.Space], // Enter opent het profiel
  cancel: [KeyboardCode.Esc],
  end: [KeyboardCode.Space, KeyboardCode.Enter],
};

export function Board({ columns, today }: { columns: Column[]; today: DateString }) {
  const { slug, can } = useOrg();
  const canMove = can("lead", "update");
  const [isLoading, startLoading] = useTransition();
  const [{ meer }, setParams] = useQueryStates(boardParsers, { shallow: false, startTransition: startLoading });
  const [collapsed, setCollapsed] = useStoredList(`bord-ingeklapt:${slug}`);

  // De kaart staat meteen op zijn nieuwe plek. Weigert de server, dan valt React terug op `columns`.
  const [saved, moveOptimistic] = useOptimistic(columns, moveCard);
  const { changeStage, waiting, dialog } = useStageChange({
    onSend: (move, send) =>
      startTransition(async () => {
        moveOptimistic(move);
        await send();
      }),
  });
  /** Het bord tijdens het slepen: de kaart schuift al mee naar een andere kolom. */
  const [drag, setDrag] = useState<{ leadId: string; columns: Column[] }>();
  const shown = drag?.columns ?? (waiting ? moveCard(saved, waiting) : saved);
  const dragged = drag && shown.flatMap((column) => column.leads).find((lead) => lead.id === drag.leadId);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // Kort vasthouden, zodat vegen op een telefoon gewoon blijft scrollen.
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: boardKeyboardCoordinates,
      keyboardCodes: KEYBOARD_CODES,
      scrollBehavior: "auto",
    }),
  );

  const isCollapsed = (stageId: string) => collapsed.includes(stageId);

  function handleDragOver({ active, over }: DragOverEvent) {
    const target = dropData(over);
    if (!drag || !over || !target) return;
    const from = columnOf(drag.columns, drag.leadId);
    const to = drag.columns.find((column) => column.id === target.stageId);
    // Binnen een kolom schuift dnd-kit zelf; in een ingeklapte kolom valt niets te tonen.
    if (!from || !to || from === to || isCollapsed(to.id)) return;

    const rect = active.rect.current.translated;
    const isBelow = !!rect && rect.top + rect.height / 2 > over.rect.top + over.rect.height / 2;
    const overIndex = to.leads.findIndex((lead) => lead.id === over.id);
    const index = overIndex < 0 ? 0 : overIndex + (isBelow ? 1 : 0);
    const move = { leadId: drag.leadId, fromStageId: from.id, stageId: to.id };
    setDrag({ ...drag, columns: moveCard(drag.columns, { ...move, ...neighbours(to, drag.leadId, index) }) });
  }

  function handleDragEnd({ over }: DragEndEvent) {
    setDrag(undefined);
    const target = dropData(over);
    const origin = columnOf(saved, drag?.leadId ?? "");
    if (!drag || !over || !target || !origin) return;
    const { leadId } = drag;
    const move = { leadId, fromStageId: origin.id, stageId: target.stageId };

    const column = drag.columns.find(({ id }) => id === target.stageId);
    const indexOf = (id: unknown) => column?.leads.findIndex((lead) => lead.id === id) ?? -1;
    const from = indexOf(leadId);
    if (!column || from < 0) {
      changeStage(move); // op een ingeklapte kolom: bovenaan
      return;
    }
    const overIndex = indexOf(over.id);
    const order = overIndex < 0 ? column.leads : arrayMove(column.leads, from, overIndex);
    const place = neighbours(
      column,
      leadId,
      order.findIndex((lead) => lead.id === leadId),
    );
    const before = neighbours(
      origin,
      leadId,
      origin.leads.findIndex((lead) => lead.id === leadId),
    );
    const isSamePlace =
      origin.id === column.id && place.afterId === before.afterId && place.beforeId === before.beforeId;
    if (!isSamePlace) changeStage({ ...move, ...place });
  }

  return (
    <DndContext
      id="bord"
      sensors={sensors}
      collisionDetection={boardCollision}
      autoScroll={{ acceleration: 4 }} // standaard 10: dan vliegen de kolommen op een telefoon voorbij
      measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
      accessibility={{
        announcements: boardAnnouncements((id) => columns.find((column) => column.id === id)?.name ?? ""),
        screenReaderInstructions: { draggable: KEYBOARD_HELP },
      }}
      onDragStart={({ active }) => setDrag({ leadId: String(active.id), columns: saved })}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setDrag(undefined)}
    >
      <div
        role="region"
        aria-label="Kanbanbord"
        className={cn(
          "-mx-4 flex min-h-64 flex-1 gap-3 overflow-x-auto px-4 pb-2 md:-mx-6 md:px-6",
          // Op een telefoon één kolom per scherm; tijdens het slepen zou dat het meescrollen tegenwerken.
          !drag && "max-sm:snap-x max-sm:snap-mandatory",
        )}
      >
        {shown.map((column) => (
          <BoardColumn
            key={column.id}
            column={column}
            today={today}
            canMove={canMove}
            isCollapsed={column.type !== "OPEN" && isCollapsed(column.id)}
            onToggle={
              column.type === "OPEN"
                ? undefined
                : () =>
                    setCollapsed(
                      isCollapsed(column.id) ? collapsed.filter((id) => id !== column.id) : [...collapsed, column.id],
                    )
            }
            onLoadMore={() => setParams({ meer: { ...meer, [column.id]: columnLimit(meer, column.id) + BOARD_STEP } })}
            isLoading={isLoading}
          />
        ))}
      </div>
      <DragOverlay>{dragged && <CardPreview lead={dragged} today={today} />}</DragOverlay>
      {dialog}
    </DndContext>
  );
}
