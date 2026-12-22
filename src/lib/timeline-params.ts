import { createLoader, parseAsInteger, parseAsStringLiteral } from "nuqs/server";
import { CONTACT_TYPES } from "@/lib/leads";

export const ACTIVITY_TYPES = [...CONTACT_TYPES, "SYSTEM"] as const;
export const TIMELINE_STEP = 50;
export const TIMELINE_MAX = 1000;

/** Url-state van de tijdlijn in het leadprofiel. */
export const timelineParsers = {
  tijdlijn: parseAsStringLiteral(ACTIVITY_TYPES),
  aantal: parseAsInteger.withDefault(TIMELINE_STEP),
};
export const loadTimelineParams = createLoader(timelineParsers);
