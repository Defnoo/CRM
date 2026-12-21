import "server-only";
import { z } from "zod";

const serverEnvSchema = z.object({
  DATABASE_URL: z.url({ message: "DATABASE_URL ontbreekt of is geen geldige url" }),
  APP_ENV: z.enum(["development", "test", "production"]).default("development"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | undefined;

/**
 * Valideert de omgevingsvariabelen bij het eerste gebruik (niet bij het importeren),
 * zodat `next build` werkt zonder database-variabelen.
 */
export function serverEnv(): ServerEnv {
  if (!cached) {
    const parsed = serverEnvSchema.safeParse(process.env);
    if (!parsed.success) {
      const fields = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
      throw new Error(`Ongeldige omgevingsvariabelen: ${fields}`);
    }
    cached = parsed.data;
  }
  return cached;
}
