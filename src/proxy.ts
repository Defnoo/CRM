import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Alleen gemak: zonder sessiecookie meteen naar /login. Dit is GEEN autorisatie: of de sessie geldig is
 * en wat iemand mag, controleren requireOrgPage en orgAction in de database.
 */
export function proxy(request: NextRequest) {
  if (getSessionCookie(request)) return NextResponse.next();
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  matcher: ["/((?!api/|login$|_next/|favicon.ico$).*)"],
};
