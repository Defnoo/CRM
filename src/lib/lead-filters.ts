import { createLoader, parseAsArrayOf, parseAsInteger, parseAsString, parseAsStringLiteral } from "nuqs/server";
import { LEAD_SOURCES } from "@/lib/leads";

/** Url-state van de leadlijst. Eén definitie voor server (loadLeadFilters) en client (useQueryStates). */
export const LEAD_SORTS = ["naam", "bedrijf", "fase", "eigenaar", "contact", "binnen"] as const;
export type LeadSort = (typeof LEAD_SORTS)[number];

export const leadFilterParsers = {
  zoek: parseAsString.withDefault(""),
  fase: parseAsArrayOf(parseAsString).withDefault([]),
  bron: parseAsArrayOf(parseAsStringLiteral(LEAD_SOURCES)).withDefault([]),
  eigenaar: parseAsArrayOf(parseAsString).withDefault([]),
  tag: parseAsArrayOf(parseAsString).withDefault([]),
  sorteer: parseAsStringLiteral(LEAD_SORTS).withDefault("binnen"),
  richting: parseAsStringLiteral(["op", "af"] as const).withDefault("af"),
  pagina: parseAsInteger.withDefault(1),
};

export const loadLeadFilters = createLoader(leadFilterParsers);
export type LeadFilters = Awaited<ReturnType<typeof loadLeadFilters>>;
