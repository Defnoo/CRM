import { toDateTimeInput } from "@/lib/dates";
import { IMPORT_FIELD_LABELS } from "@/lib/import/columns";
import { writeCsv } from "@/lib/import/write-csv";
import { SOURCE_LABELS, type LeadSource } from "@/lib/leads";

type ExportLead = Record<
  "firstName" | "lastName" | "company" | "jobTitle" | "email" | "phone" | "linkedinUrl" | "website" | "notes",
  string | null
> & {
  receivedAt: Date;
  source: LeadSource;
  sourceDetail: string | null;
  lostReasonText: string | null;
  lastActivityAt: Date | null;
  stage: { name: string; type: "OPEN" | "WON" | "LOST" };
  lostReason: { label: string } | null;
  owner: { user: { name: string } };
  tags: { tag: { name: string } }[];
};

/**
 * Excel voert een cel die met = + - of @ begint uit als formule. Leads komen ook van buiten, dus zulke cellen krijgen
 * een apostrof ervoor. Een telefoonnummer als +31 6 12345678 is geen formule en blijft zoals het is.
 */
const safe = (cell: string) =>
  /^[=@\t\r]/.test(cell) || (/^[+-]/.test(cell) && !/^[+-][\d\s().-]*$/.test(cell)) ? `'${cell}` : cell;

/** 22-12-2026: zo herkent zowel Nederlandse Excel als onze eigen import een datum. */
const day = (date: Date | null, timeZone: string) =>
  date ? toDateTimeInput(date, timeZone).slice(0, 10).split("-").reverse().join("-") : "";

/** De eerste kolommen heten zoals bij de import, zodat een export ook weer in te lezen is. */
export function leadsToCsv(leads: ExportLead[], timeZone: string): string {
  const columns: [string, (lead: ExportLead) => string | null | false][] = [
    [IMPORT_FIELD_LABELS.firstName, (lead) => lead.firstName],
    [IMPORT_FIELD_LABELS.lastName, (lead) => lead.lastName],
    [IMPORT_FIELD_LABELS.company, (lead) => lead.company],
    [IMPORT_FIELD_LABELS.jobTitle, (lead) => lead.jobTitle],
    [IMPORT_FIELD_LABELS.email, (lead) => lead.email],
    [IMPORT_FIELD_LABELS.phone, (lead) => lead.phone],
    [IMPORT_FIELD_LABELS.linkedinUrl, (lead) => lead.linkedinUrl],
    [IMPORT_FIELD_LABELS.website, (lead) => lead.website],
    [IMPORT_FIELD_LABELS.notes, (lead) => lead.notes],
    [IMPORT_FIELD_LABELS.receivedAt, (lead) => day(lead.receivedAt, timeZone)],
    ["Bron", (lead) => [SOURCE_LABELS[lead.source], lead.sourceDetail].filter(Boolean).join(": ")],
    ["Fase", (lead) => lead.stage.name],
    [
      "Reden verloren",
      (lead) => lead.stage.type === "LOST" && [lead.lostReason?.label, lead.lostReasonText].filter(Boolean).join(": "),
    ],
    ["Eigenaar", (lead) => lead.owner.user.name],
    ["Tags", (lead) => lead.tags.map(({ tag }) => tag.name).join(", ")],
    ["Laatste contact", (lead) => day(lead.lastActivityAt, timeZone)],
  ];
  return writeCsv([
    columns.map(([header]) => header),
    ...leads.map((lead) => columns.map(([, valueOf]) => safe(valueOf(lead) || ""))),
  ]);
}
