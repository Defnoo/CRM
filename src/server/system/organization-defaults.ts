import type { StageMetricKey, StageType } from "@/generated/prisma/client";

/** Standaardinrichting van een nieuwe organisatie (PRD §4.4). In versie 1 niet aanpasbaar in de UI. */
export const DEFAULT_PIPELINE_NAME = "Leads";

export const DEFAULT_STAGES: { name: string; color: string; type: StageType; metricKey?: StageMetricKey }[] = [
  { name: "Nieuw", color: "#64748b", type: "OPEN" },
  { name: "Benaderd", color: "#0ea5e9", type: "OPEN", metricKey: "CONTACTED" },
  { name: "Reactie", color: "#6366f1", type: "OPEN" },
  { name: "Gesprek gepland", color: "#a855f7", type: "OPEN", metricKey: "MEETING" },
  { name: "Voorstel", color: "#f59e0b", type: "OPEN", metricKey: "PROPOSAL" },
  { name: "Gewonnen", color: "#16a34a", type: "WON" },
  { name: "Verloren", color: "#dc2626", type: "LOST" },
];

export const DEFAULT_LOST_REASONS = [
  "Geen budget",
  "Geen interesse",
  "Verkeerde contactpersoon",
  "Gekozen voor concurrent",
  "Geen reactie",
  "Anders",
];
