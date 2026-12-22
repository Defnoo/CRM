import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "./auth";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  isPlatformAdmin: boolean;
  mustChangePassword: boolean;
  lastOrganizationId: string | null;
};

/** De ingelogde gebruiker, vers uit de database (geen cookie-cache). `null` = niet ingelogd of geblokkeerd. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  // Eerst de headers: tijdens de build stopt Next.js hier met vooraf renderen, vóór er geheimen nodig zijn.
  const requestHeaders = await headers();
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  if (!session || session.user.banned) return null;
  const { user } = session;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    isPlatformAdmin: user.role === "admin",
    mustChangePassword: user.mustChangePassword ?? false,
    lastOrganizationId: user.lastOrganizationId ?? null,
  };
});

/** Voor pagina's: niet ingelogd → /login, tijdelijk wachtwoord → eerst wijzigen. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/wachtwoord-wijzigen");
  return user;
}
