import { z } from "zod";
import { CALL_OUTCOMES, CONTACT_TYPES } from "@/lib/leads";
import { idSchema, optionalText, pastDateTime } from "./lead";

const NOTE_REQUIRED = { path: ["body"], message: "Typ een notitie" };

export const createActivitySchema = z
  .object({
    leadId: idSchema,
    type: z.enum(CONTACT_TYPES, "Kies een type"),
    body: optionalText(10_000),
    outcome: z.enum(CALL_OUTCOMES).nullish(),
    occurredAt: pastDateTime.optional(),
    isInternal: z.boolean().default(false),
  })
  .refine((activity) => activity.type !== "NOTE" || activity.body, NOTE_REQUIRED)
  .refine((activity) => !activity.isInternal || activity.type === "NOTE", {
    path: ["isInternal"],
    message: "Alleen een notitie kan intern zijn",
  });

export const updateActivitySchema = z.object({
  activityId: idSchema,
  body: optionalText(10_000),
  outcome: z.enum(CALL_OUTCOMES).nullish(),
  occurredAt: pastDateTime,
});

export const activityIdSchema = z.object({ activityId: idSchema });

export type CreateActivityInput = z.output<typeof createActivitySchema>;
export type UpdateActivityInput = z.output<typeof updateActivitySchema>;
