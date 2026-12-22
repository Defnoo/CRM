import {
  createLoader,
  createSerializer,
  parseAsArrayOf,
  parseAsInteger,
  parseAsString,
  parseAsStringLiteral,
} from "nuqs/server";
import { LEAD_SOURCES } from "@/lib/leads";
import { PERIODS } from "@/lib/periods";

/** Url-state van de leadlijst. Eén definitie voor server (loadLeadFilters) en client (useQueryStates). */
export const LEAD_SORTS = ["naam", "bedrijf", "fase", "eigenaar", "contact", "binnen"] as const;
export type LeadSort = (typeof LEAD_SORTS)[number];

export const leadFilterParsers = {
  zoek: parseAsString.withDefault(""),
  fase: parseAsArrayOf(parseAsString).withDefault([]),
  bron: parseAsArrayOf(parseAsStringLiteral(LEAD_SOURCES)).withDefault([]),
  eigenaar: parseAsArrayOf(parseAsString).withDefault([]),
  tag: parseAsArrayOf(parseAsString).withDefault([]),
  /** "geen" = open leads zonder openstaande taak. */
  stap: parseAsStringLiteral(["geen"] as const),
  /** Leads die in deze periode binnenkwamen of (voor het eerst) gewonnen zijn: doorklikken vanaf het dashboard. */
  binnengekomen: parseAsStringLiteral(PERIODS),
  gewonnen: parseAsStringLiteral(PERIODS),
  sorteer: parseAsStringLiteral(LEAD_SORTS).withDefault("binnen"),
  richting: parseAsStringLiteral(["op", "af"] as const).withDefault("af"),
  pagina: parseAsInteger.withDefault(1),
};

export const loadLeadFilters = createLoader(leadFilterParsers);
export const serializeLeadFilters = createSerializer(leadFilterParsers);
export type LeadFilters = Awaited<ReturnType<typeof loadLeadFilters>>;

export function hasLeadFilters(filters: LeadFilters): boolean {
  const { zoek, fase, bron, eigenaar, tag, stap, binnengekomen, gewonnen } = filters;
  return !!(zoek || stap || binnengekomen || gewonnen) || [fase, bron, eigenaar, tag].some((value) => value.length > 0);
}
