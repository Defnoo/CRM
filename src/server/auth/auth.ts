import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { admin, organization, twoFactor } from "better-auth/plugins";
import { serverEnv } from "@/env";
import { APP_NAME, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/constants";
import { basePrisma } from "@/server/db/client";
import { accessControl, orgRoles } from "./permissions";

function createAuth() {
  const env = serverEnv();
  return betterAuth({
    appName: APP_NAME,
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: prismaAdapter(basePrisma(), { provider: "postgresql", transaction: true }),
    telemetry: { enabled: false },
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
    },
    user: {
      additionalFields: {
        mustChangePassword: { type: "boolean", required: false, defaultValue: false, input: false },
        lastOrganizationId: { type: "string", required: false, input: false },
      },
    },
    // Geldt voor verzoeken via /api/auth. Daarvan staat alleen inloggen open (zie de route handler).
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: { "/sign-in/email": { window: 60, max: 10 } },
    },
    advanced: {
      // Prisma maakt de id's (UUIDv7), zodat alle tabellen hetzelfde type gebruiken.
      database: { generateId: false },
      // Railway zet X-Real-IP zelf. X-Forwarded-For kan de bezoeker deels invullen.
      ipAddress: { ipAddressHeaders: ["x-real-ip"] },
    },
    plugins: [
      admin(),
      organization({ ac: accessControl, roles: orgRoles, creatorRole: "owner", allowUserToCreateOrganization: false }),
      // Alleen een authenticator-app. Bij het inloggen maximaal 5 codes per poging; na 10 foute codes 15 minuten dicht.
      twoFactor(),
      nextCookies(), // moet de laatste zijn
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

let cached: Auth | undefined;

/** Pas bij het eerste gebruik aangemaakt, zodat `next build` zonder geheimen werkt. */
export function getAuth(): Auth {
  cached ??= createAuth();
  return cached;
}
