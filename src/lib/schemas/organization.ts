import { z } from "zod";
import { SLUG_MAX_LENGTH } from "@/lib/slug";

export const organizationSchema = z.object({
  name: z.string().trim().min(2, "Vul een naam van minstens 2 tekens in").max(80, "Maximaal 80 tekens"),
  slug: z
    .string()
    .trim()
    .min(2, "Vul een url-naam van minstens 2 tekens in")
    .max(SLUG_MAX_LENGTH, `Maximaal ${SLUG_MAX_LENGTH} tekens`)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Gebruik alleen kleine letters, cijfers en losse streepjes"),
});

export const archiveOrganizationSchema = z.object({ archived: z.boolean() });
