import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";
import { authSettings, databaseUrl } from "@/lib/env";
import { isPublicAuthPath, LOGIN_URL } from "@/lib/auth-routes";

/**
 * A cheap, cookie-only gate: signed-out visitors to private pages go to the
 * sign-in page. Pages still validate the session itself through getViewer().
 */
export async function proxy(request: NextRequest) {
  if (!authSettings() || !databaseUrl()) return NextResponse.next();
  if (isPublicAuthPath(request.nextUrl.pathname)) return NextResponse.next();
  if (getSessionCookie(request)) return NextResponse.next();

  const login = new URL(LOGIN_URL, request.url);
  login.searchParams.set("returnTo", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: [
    "/",
    "/trips",
    "/trips/new",
    "/welcome",
    "/trips/:path*",
    "/account",
    "/account/:path*",
    "/admin",
    "/admin/:path*",
    "/invite/:path*",
    "/auth/callback",
  ],
};
