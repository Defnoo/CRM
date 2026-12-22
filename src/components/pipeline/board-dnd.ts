import {
  closestCenter,
  KeyboardCode,
  type Announcements,
  type ClientRect,
  type CollisionDetection,
  type DroppableContainer,
  type KeyboardCoordinateGetter,
} from "@dnd-kit/core";

/** Slepen op het bord: waar hangt de kaart boven, en waar brengen de pijltjestoetsen hem heen. */

/** Bij elke kolom en kaart als `data` meegegeven aan dnd-kit. */
export type DropData = { type: "column" | "card"; stageId: string; label: string };

export const dropData = (item: { data: { current?: Record<string, unknown> } } | null | undefined) =>
  item?.data.current as (DropData & { sortable?: { items: string[]; index: number } }) | undefined;

const centerX = (rect: ClientRect) => rect.left + rect.width / 2;
const centerY = (rect: ClientRect) => rect.top + rect.height / 2;
const byDistance =
  <T>(distance: (item: T) => number) =>
  (a: T, b: T) =>
    distance(a) - distance(b);

/**
 * Eerst de kolom onder de aanwijzer (alleen horizontaal, dus ook boven of onder de kaarten), dan de
 * dichtstbijzijnde kaart in die kolom. Een lege of ingeklapte kolom is zelf het doel.
 */
export const boardCollision: CollisionDetection = (args) => {
  const x = args.pointerCoordinates?.x ?? centerX(args.collisionRect);
  const distance = (container: DroppableContainer) => {
    const rect = args.droppableRects.get(container.id);
    return rect ? Math.max(rect.left - x, x - rect.right, 0) : Infinity;
  };
  const [column] = args.droppableContainers
    .filter((container) => dropData(container)?.type === "column")
    .sort(byDistance(distance));
  if (!column) return [];
  const cards = args.droppableContainers.filter((container) => {
    const data = dropData(container);
    return data?.type === "card" && data.stageId === column.id;
  });
  const closest = closestCenter({ ...args, droppableContainers: cards });
  return closest.length > 0 ? closest : [{ id: column.id }];
};

/** Omhoog/omlaag: de vorige of volgende kaart. Links/rechts: de kolom ernaast, op dezelfde hoogte. */
export const boardKeyboardCoordinates: KeyboardCoordinateGetter = (event, { context, currentCoordinates }) => {
  const { collisionRect, droppableContainers, droppableRects, over } = context;
  const step = { [KeyboardCode.Down]: 1, [KeyboardCode.Right]: 1, [KeyboardCode.Up]: -1, [KeyboardCode.Left]: -1 }[
    event.code
  ];
  const data = dropData(over);
  if (!step || !collisionRect || !data) return;
  event.preventDefault();

  // Middelpunt op middelpunt, zodat boardCollision precies op het bedoelde doel uitkomt.
  const centeredOn = (x: number, y: number) => ({
    x: currentCoordinates.x + x - centerX(collisionRect),
    y: currentCoordinates.y + y - centerY(collisionRect),
  });

  if (event.code === KeyboardCode.Down || event.code === KeyboardCode.Up) {
    const target = data.sortable?.items[data.sortable.index + step];
    const rect = target && droppableRects.get(target);
    return rect ? centeredOn(centerX(rect), centerY(rect)) : undefined;
  }

  const containers = droppableContainers.getEnabled();
  const columns = containers
    .filter((container) => dropData(container)?.type === "column")
    .flatMap(({ id }) => {
      const rect = droppableRects.get(id);
      return rect ? [{ id, rect }] : [];
    })
    .sort(byDistance(({ rect }) => rect.left));
  const next = columns[columns.findIndex(({ id }) => id === data.stageId) + step];
  if (!next) return;
  const [card] = containers
    .filter((container) => dropData(container)?.type === "card" && dropData(container)?.stageId === next.id)
    .flatMap(({ id }) => droppableRects.get(id) ?? [])
    .sort(byDistance((rect) => Math.abs(centerY(rect) - centerY(collisionRect))));
  return centeredOn(centerX(next.rect), card ? centerY(card) : centerY(collisionRect));
};

const place = (over: Parameters<Announcements["onDragOver"]>[0]["over"], stageName: (id: string) => string) => {
  const data = dropData(over);
  if (!data) return undefined;
  const position = data.sortable ? `, plek ${data.sortable.index + 1} van ${data.sortable.items.length}` : "";
  return `fase ${stageName(data.stageId)}${position}`;
};

export const KEYBOARD_HELP =
  "Druk op spatie om deze lead op te pakken. Verplaats met de pijltjestoetsen. Druk nog eens op spatie om neer te zetten, of op Escape om te annuleren. Enter opent het profiel.";

/** Wat een schermlezer hoort tijdens het slepen. */
export const boardAnnouncements = (stageName: (id: string) => string): Announcements => ({
  onDragStart: ({ active }) => `${dropData(active)?.label} opgepakt.`,
  onDragOver: ({ over }) => place(over, stageName),
  onDragEnd: ({ active, over }) =>
    `${dropData(active)?.label} neergezet in ${place(over, stageName) ?? "dezelfde fase"}.`,
  onDragCancel: ({ active }) => `Verplaatsen van ${dropData(active)?.label} geannuleerd.`,
});
