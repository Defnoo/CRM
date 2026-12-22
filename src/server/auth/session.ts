import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "./auth";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  isPlatformAdmin: boolean;
  mustChangePassword: boolean;
  hasTwoFactor: boolean;
  /** Een beheerder kan bij alle klanten en werkt daarom nooit zonder tweestapsverificatie. */
  mustSetUpTwoFactor: boolean;
  lastOrganizationId: string | null;
};

/** De ingelogde gebruiker, vers uit de database (geen cookie-cache). `null` = niet ingelogd of geblokkeerd. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  // Eerst de headers: tijdens de build stopt Next.js hier met vooraf renderen, vóór er geheimen nodig zijn.
  const requestHeaders = new Headers(await headers());
  // Zet een Server Action een nieuwe sessie, dan ververst Next.js meteen de pagina. Alleen cookies() kent die sessie dan.
  requestHeaders.set("cookie", (await cookies()).toString());
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  if (!session || session.user.banned) return null;
  const { user } = session;
  const isPlatformAdmin = user.role === "admin";
  const hasTwoFactor = user.twoFactorEnabled ?? false;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    isPlatformAdmin,
    mustChangePassword: user.mustChangePassword ?? false,
    hasTwoFactor,
    mustSetUpTwoFactor: isPlatformAdmin && !hasTwoFactor,
    lastOrganizationId: user.lastOrganizationId ?? null,
  };
});

/** Voor pagina's: niet ingelogd → /login, daarna eerst een eigen wachtwoord en (beheerder) tweestapsverificatie. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/wachtwoord-wijzigen");
  if (user.mustSetUpTwoFactor) redirect("/tweestaps-instellen");
  return user;
}
