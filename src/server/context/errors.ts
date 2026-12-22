import "server-only";
import type { FieldErrors } from "@/lib/action-result";

/** Een verwachte fout met een Nederlandse melding die de gebruiker mag zien. */
export class AppError extends Error {
  override name = "AppError";
  constructor(
    message: string,
    readonly fieldErrors?: FieldErrors,
  ) {
    super(message);
  }
}

export const MESSAGES = {
  notSignedIn: "Je bent uitgelogd. Log opnieuw in.",
  mustChangePassword: "Kies eerst een nieuw wachtwoord.",
  mustSetUpTwoFactor: "Stel eerst tweestapsverificatie in.",
  organizationNotFound: "Deze organisatie bestaat niet of je hebt geen toegang.",
  forbidden: "Je hebt geen rechten voor deze actie.",
  archived: "Deze organisatie is gearchiveerd en kan niet worden gewijzigd.",
  invalidInput: "Controleer de gemarkeerde velden.",
  unexpected: "Er ging iets mis. Probeer het opnieuw.",
} as const;

/** Is dit een schending van een unieke index (bijv. twee gelijktijdige verzoeken)? */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && (error as { code?: unknown }).code === "P2002";
}

/**
 * Logt een onverwachte fout zonder de melding zelf: Prisma zet de invoer (namen, e-mailadressen)
 * in de foutmelding, en persoonsgegevens horen niet in logs.
 */
export function logUnexpectedError(where: string, error: unknown): void {
  const { name, code, stack } = (error instanceof Error ? error : {}) as Error & { code?: string };
  const frames = stack
    ?.split("\n")
    .filter((line) => /^\s+at /.test(line))
    .slice(0, 6)
    .join("\n");
  console.error(`[${where}] ${name ?? "Onbekende fout"}${code ? ` (${code})` : ""}\n${frames ?? ""}`);
}
