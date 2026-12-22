import { createLoader, createParser } from "nuqs/server";
import type { LeadSource } from "@/lib/leads";
import type { TaskItem } from "@/lib/tasks";

/** Regels van het kanbanbord die server, browser en tests delen. */

export type BoardLead = {
  id: string;
  name: string;
  company: string | null;
  ownerName: string;
  source: LeadSource;
  daysInStage: number;
  nextTask: Pick<TaskItem, "title" | "dueDate" | "dueTime"> | null;
};

export type BoardColumn = {
  id: string;
  name: string;
  color: string;
  type: "OPEN" | "WON" | "LOST";
  /** Alle leads in deze kolom, ook wat nog niet geladen is. */
  total: number;
  leads: BoardLead[];
};

/** Zet een lead in een fase, onder `afterId` of anders boven `beforeId`; zonder die twee bovenaan. */
export type BoardMove = {
  leadId: string;
  fromStageId: string;
  stageId: string;
  afterId?: string | null;
  beforeId?: string | null;
};

export const BOARD_STEP = 50;
export const BOARD_MAX = 1000;
/** Gewonnen en verloren leads verdwijnen na deze periode van het bord, niet uit de leadlijst. */
export const CLOSED_DAYS = 30;

/** Kaarten per kolom na "Meer laden": "faseId:100,faseId:150". */
const parseAsLimits = createParser<Record<string, number>>({
  parse: (value) =>
    Object.fromEntries(
      value.split(",").flatMap((part) => {
        const [id, limit] = part.split(":");
        return id && Number.isInteger(Number(limit)) ? [[id, Number(limit)]] : [];
      }),
    ),
  serialize: (limits) =>
    Object.entries(limits)
      .map(([id, limit]) => `${id}:${limit}`)
      .join(","),
  eq: (a, b) => JSON.stringify(a) === JSON.stringify(b),
});
export const boardParsers = { meer: parseAsLimits.withDefault({}) };
export const loadBoardParams = createLoader(boardParsers);

export const columnLimit = (limits: Record<string, number>, stageId: string) =>
  Math.min(Math.max(limits[stageId] ?? BOARD_STEP, BOARD_STEP), BOARD_MAX);

export const columnOf = (columns: BoardColumn[], leadId: string) =>
  columns.find((column) => column.leads.some((lead) => lead.id === leadId));

/** Het bord na een verplaatsing. Rekent met dezelfde buren als de server (findPosition). */
export function moveCard(columns: BoardColumn[], move: BoardMove): BoardColumn[] {
  const source = columnOf(columns, move.leadId);
  const lead = source?.leads.find(({ id }) => id === move.leadId);
  if (!source || !lead || !columns.some(({ id }) => id === move.stageId)) return columns;

  return columns.map((column) => {
    if (column !== source && column.id !== move.stageId) return column;
    const leads = column.leads.filter(({ id }) => id !== move.leadId);
    if (column.id !== move.stageId) return { ...column, leads, total: column.total - 1 };

    const above = leads.findIndex(({ id }) => id === move.afterId);
    const below = leads.findIndex(({ id }) => id === move.beforeId);
    const index = above >= 0 ? above + 1 : Math.max(below, 0);
    const isNew = column !== source;
    leads.splice(index, 0, isNew ? { ...lead, daysInStage: 0 } : lead);
    return { ...column, leads, total: column.total + (isNew ? 1 : 0) };
  });
}

/**
 * De buren van plek `index` in een kolom, zonder de kaart zelf. Helemaal onderaan een kolom die nog niet
 * volledig geladen is, komt de kaart één plek hoger: anders verdwijnt hij achter "Meer laden".
 */
export function neighbours(column: BoardColumn, leadId: string, index: number) {
  const others = column.leads.filter(({ id }) => id !== leadId);
  const hasMore = column.total > column.leads.length;
  const last = hasMore ? Math.max(others.length - 1, 0) : others.length;
  const at = Math.min(Math.max(index, 0), last);
  return { afterId: others[at - 1]?.id ?? null, beforeId: others[at]?.id ?? null };
}
