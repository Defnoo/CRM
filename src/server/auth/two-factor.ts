import "server-only";
import { headers } from "next/headers";
import { APIError } from "better-auth/api";
import { renderSVG } from "uqr";
import { AppError, MESSAGES } from "@/server/context/errors";
import { basePrisma } from "@/server/db/client";
import { getAuth } from "./auth";

/**
 * Tweestapsverificatie via Better Auth. De http-eindpunten van de plugin zijn dicht (zie de route handler); alles
 * loopt via Server Actions. Geheimen en herstelcodes gaan één keer naar de browser en nooit naar de logs.
 */
const invalid = (field: string, message: string) => new AppError(MESSAGES.invalidInput, { [field]: message });

function explain(error: unknown): unknown {
  if (!(error instanceof APIError)) return error;
  switch (error.body?.code) {
    case "INVALID_PASSWORD":
      return invalid("password", "Dit wachtwoord klopt niet");
    case "INVALID_CODE":
    case "INVALID_BACKUP_CODE":
      return invalid("code", "Deze code klopt niet");
    case "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE":
    case "INVALID_TWO_FACTOR_COOKIE":
      return new AppError("Deze inlogpoging is verlopen. Log opnieuw in met je wachtwoord.");
    case "ACCOUNT_TEMPORARILY_LOCKED":
      return new AppError("Te veel foute codes. Wacht een kwartier en probeer het opnieuw.");
    case "TOTP_ALREADY_ENABLED":
      return new AppError("Tweestapsverificatie staat al aan. Ververs de pagina.");
    default:
      return error;
  }
}

async function attempt<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw explain(error);
  }
}

export type TwoFactorSetup = { qrCode: string; secret: string; backupCodes: string[] };

/** Maakt een nieuw geheim. Het telt pas na de eerste geldige code (`confirmTwoFactor`). */
export async function startTwoFactor(password: string): Promise<TwoFactorSetup> {
  const result = await attempt(async () =>
    getAuth().api.enableTwoFactor({ body: { password, method: "totp" }, headers: await headers() }),
  );
  if (result.method !== "totp") throw new Error("Onverwachte methode");
  const { totpURI, backupCodes } = result;
  return {
    qrCode: `data:image/svg+xml;utf8,${encodeURIComponent(renderSVG(totpURI))}`,
    secret: new URL(totpURI).searchParams.get("secret") ?? "",
    backupCodes,
  };
}

/** Zet tweestapsverificatie aan. Andere sessies kwamen zonder code binnen en vervallen. */
export async function confirmTwoFactor(userId: string, code: string): Promise<void> {
  // Vooraf opzoeken: Better Auth vervangt de huidige sessie door een nieuwe, met dezelfde aanmaakdatum.
  const before = await basePrisma().session.findMany({ where: { userId }, select: { id: true } });
  await attempt(async () => getAuth().api.verifyTOTP({ body: { code }, headers: await headers() }));
  await basePrisma().session.deleteMany({ where: { id: { in: before.map(({ id }) => id) } } });
}

export async function disableTwoFactor(password: string): Promise<void> {
  await attempt(async () => getAuth().api.disableTwoFactor({ body: { password }, headers: await headers() }));
}

/** Nieuwe herstelcodes; de oude werken daarna niet meer. */
export async function renewBackupCodes(password: string): Promise<string[]> {
  const { backupCodes } = await attempt(async () =>
    getAuth().api.generateBackupCodes({ body: { password }, headers: await headers() }),
  );
  return backupCodes;
}

/** Tweede stap van het inloggen: maakt de sessie aan. Een herstelcode werkt één keer. */
export async function completeSignIn(code: string): Promise<void> {
  const { api } = getAuth();
  const isFromApp = /^\d{6}$/.test(code);
  await attempt(async () => {
    const request = { body: { code }, headers: await headers() };
    return isFromApp ? api.verifyTOTP(request) : api.verifyBackupCode(request);
  });
}
