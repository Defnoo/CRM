/** Labels en weergaveregels voor leads. Client-veilig. */

export const LEAD_SOURCES = ["LINKEDIN", "COLD_OUTREACH", "REFERRAL", "WEBSITE", "EVENT", "OTHER"] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

export const SOURCE_LABELS: Record<LeadSource, string> = {
  LINKEDIN: "LinkedIn",
  COLD_OUTREACH: "Koude acquisitie",
  REFERRAL: "Doorverwijzing",
  WEBSITE: "Website",
  EVENT: "Evenement",
  OTHER: "Anders",
};

/** Contactmomenten die een gebruiker kan toevoegen; SYSTEM maakt alleen de app zelf. */
export const CONTACT_TYPES = ["CALL", "EMAIL", "LINKEDIN", "MEETING", "NOTE"] as const;
export type ContactType = (typeof CONTACT_TYPES)[number];
export type ActivityType = ContactType | "SYSTEM";

export const ACTIVITY_LABELS: Record<ActivityType, string> = {
  CALL: "Gebeld",
  EMAIL: "E-mail",
  LINKEDIN: "LinkedIn-bericht",
  MEETING: "Gesprek",
  NOTE: "Notitie",
  SYSTEM: "Systeem",
};

export const CALL_OUTCOMES = ["REACHED", "NOT_REACHED", "VOICEMAIL"] as const;
export type CallOutcome = (typeof CALL_OUTCOMES)[number];

export const OUTCOME_LABELS: Record<CallOutcome, string> = {
  REACHED: "Bereikt",
  NOT_REACHED: "Niet bereikt",
  VOICEMAIL: "Voicemail",
};

/** Wat er automatisch in de tijdlijn komt. Bevat namen zoals ze op dat moment waren. */
export type SystemMetadata =
  | { event: "lead_created"; stage: string }
  | { event: "lead_imported"; importJobId: string; fileName: string }
  | { event: "stage_changed"; from: string; to: string; lostReason?: string }
  | { event: "owner_changed"; from: string; to: string };

export function systemText(metadata: SystemMetadata): string {
  switch (metadata.event) {
    case "lead_created":
      return `Lead aangemaakt in ${metadata.stage}`;
    case "lead_imported":
      return `Geïmporteerd uit ${metadata.fileName}`;
    case "stage_changed":
      return `Fase gewijzigd van ${metadata.from} naar ${metadata.to}${metadata.lostReason ? ` (${metadata.lostReason})` : ""}`;
    case "owner_changed":
      return `Eigenaar gewijzigd van ${metadata.from} naar ${metadata.to}`;
  }
}

type NamedLead = {
  firstName?: string | null;
  lastName?: string | null;
  company?: string | null;
  email?: string | null;
};

export function leadName({ firstName, lastName, company, email }: NamedLead): string {
  return [firstName, lastName].filter(Boolean).join(" ") || company || email || "Naamloze lead";
}

/** "1 lead", "1.250 leads" */
export function countLeads(count: number): string {
  return `${count.toLocaleString("nl-NL")} ${count === 1 ? "lead" : "leads"}`;
}
