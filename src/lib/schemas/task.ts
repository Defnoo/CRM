import { z } from "zod";
import { idSchema, optionalText } from "./lead";

const taskFields = z.object({
  title: z
    .string()
    .transform((value) => value.replaceAll("\u0000", "").trim())
    .pipe(z.string().min(1, "Vul een titel in").max(200, "Maximaal 200 tekens")),
  dueDate: z.iso
    .date("Kies een geldige datum")
    .refine((value) => value >= "2000-01-01" && value <= "2100-12-31", "Kies een geldige datum"),
  dueTime: z
    .union([z.literal(""), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Vul een geldige tijd in")])
    .nullable()
    .transform((value) => value || null),
  assigneeId: idSchema,
  leadId: idSchema.nullable(),
  notes: optionalText(5000),
});

/** Zonder toegewezen lid is de taak voor jezelf. */
export const createTaskSchema = taskFields.partial().required({ title: true, dueDate: true });
export const updateTaskSchema = taskFields.partial().extend({ taskId: idSchema });
export const taskIdSchema = z.object({ taskId: idSchema });
export const searchLeadsSchema = z.object({ query: z.string().max(100) });

export type CreateTaskInput = z.output<typeof createTaskSchema>;
export type UpdateTaskInput = z.output<typeof updateTaskSchema>;
