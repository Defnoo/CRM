import { getAuth } from "@/server/auth/auth";

/**
 * Better Auth opent standaard tientallen eindpunten (gebruikers beheren, rollen wijzigen, organisaties).
 * Die zouden onze eigen rechtencontrole en de verplichte wachtwoordwijziging omzeilen. Alleen inloggen
 * staat daarom open, mét rate limiting. De rest loopt via Server Actions.
 */
const ALLOWED_POST_PATHS = new Set(["/api/auth/sign-in/email"]);

export async function POST(request: Request): Promise<Response> {
  if (!ALLOWED_POST_PATHS.has(new URL(request.url).pathname)) {
    return Response.json({ message: "Niet gevonden" }, { status: 404 });
  }
  return getAuth().handler(request);
}
