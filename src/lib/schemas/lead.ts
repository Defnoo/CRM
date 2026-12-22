import { z } from "zod";
import { LEAD_SOURCES } from "@/lib/leads";
import { normalizeLinkedInUrl, normalizeWebsite } from "@/lib/normalize";

export const idSchema = z.string().min(1).max(64);

/** Getrimde tekst; leeg wordt `null` (veld leegmaken). Postgres weigert nultekens. */
export const optionalText = (max: number) =>
  z
    .string()
    .nullable()
    .transform((value) => value?.replaceAll("\u0000", "").trim() || null)
    .refine((value) => !value || value.length <= max, `Maximaal ${max} tekens`);

const CLOCK_SKEW_MS = 5 * 60_000;
const EARLIEST = new Date("1990-01-01T00:00:00Z");

/** Tijdstip in het verleden, als ISO-tekst met tijdzone. */
export const pastDateTime = z.iso
  .datetime({ offset: true, error: "Vul een geldige datum en tijd in" })
  .transform((value) => new Date(value))
  .refine((value) => value >= EARLIEST, "Deze datum ligt te ver in het verleden")
  .refine((value) => value.getTime() <= Date.now() + CLOCK_SKEW_MS, "Deze datum ligt in de toekomst");

const optionalUrl = (normalize: (value: string) => string | null, message: string) =>
  optionalText(500).transform((value, ctx) => {
    if (!value) return null;
    const url = normalize(value);
    if (!url) ctx.addIssue({ code: "custom", message });
    return url;
  });

/** Per veld te gebruiken voor controle tijdens het invullen. */
export const leadFields = z.object({
  firstName: optionalText(80),
  lastName: optionalText(80),
  company: optionalText(120),
  jobTitle: optionalText(120),
  email: optionalText(254).refine(
    (value) => !value || z.email().safeParse(value).success,
    "Vul een geldig e-mailadres in",
  ),
  phone: optionalText(40),
  linkedinUrl: optionalUrl(normalizeLinkedInUrl, "Vul een link naar een LinkedIn-profiel of -bedrijf in"),
  website: optionalUrl(normalizeWebsite, "Vul een geldig webadres in"),
  source: z.enum(LEAD_SOURCES, "Kies een bron"),
  sourceDetail: optionalText(120),
  ownerId: idSchema,
  notes: optionalText(5000),
  receivedAt: pastDateTime,
  /** Tags op naam: bestaande worden hergebruikt, nieuwe aangemaakt. */
  tags: z
    .array(z.string().trim().min(1).max(40, "Een tag heeft maximaal 40 tekens"))
    .max(20, "Maximaal 20 tags per lead"),
});

export const IDENTITY_MESSAGE = "Vul een voornaam, bedrijf of e-mailadres in";

export const createLeadSchema = leadFields
  .partial()
  .required({ source: true })
  .extend({ stageId: idSchema.optional() })
  .refine((lead) => lead.firstName || lead.company || lead.email, { path: ["firstName"], message: IDENTITY_MESSAGE });

/** Alleen de meegestuurde velden wijzigen; de fase loopt altijd via changeLeadStage. */
export const updateLeadSchema = leadFields.partial().extend({ leadId: idSchema });

export const changeLeadStageSchema = z.object({
  leadId: idSchema,
  stageId: idSchema,
  lostReasonId: idSchema.nullish(),
  lostReasonText: optionalText(200).optional(),
  /** Plek op het bord: onder deze lead, of anders boven `beforeId`. */
  afterId: idSchema.nullish(),
  beforeId: idSchema.nullish(),
});

export const leadIdSchema = z.object({ leadId: idSchema });
export const checkLeadEmailSchema = z.object({ email: z.string().max(254), exceptLeadId: idSchema.optional() });

/** Zoveel leads per verzoek; de browser stuurt een grotere selectie in stukken, met voortgang. */
export const BULK_BATCH = 50;
/** Zoveel leads in één selectie. */
export const BULK_LIMIT = 1000;

const leadIds = z.array(idSchema).min(1).max(BULK_BATCH);
const tagName = leadFields.shape.tags.element;
export const bulkUpdateLeadsSchema = z.object({
  leadIds,
  change: z.discriminatedUnion("type", [
    changeLeadStageSchema
      .pick({ stageId: true, lostReasonId: true, lostReasonText: true })
      .extend({ type: z.literal("stage") }),
    z.object({ type: z.literal("owner"), ownerId: idSchema }),
    z.object({ type: z.literal("addTag"), tag: tagName }),
    z.object({ type: z.literal("removeTag"), tag: tagName }),
  ]),
});
export const leadIdsSchema = z.object({ leadIds });
/** De filters zoals ze in de url staan. */
export const leadFilterQuerySchema = z.object({ query: z.string().max(4000) });

export type BulkChange = z.input<typeof bulkUpdateLeadsSchema>["change"];
export type BulkUpdateLeadsInput = z.output<typeof bulkUpdateLeadsSchema>;
export type CreateLeadInput = z.output<typeof createLeadSchema>;
export type UpdateLeadInput = z.output<typeof updateLeadSchema>;
export type ChangeLeadStageInput = z.output<typeof changeLeadStageSchema>;
