export const LOGIN_URL = "/sign-in";

/** Routes anyone may open while signed out. They are never bounced to the sign-in page. */
const PUBLIC_PATHS = ["/", "/trips/nyc-weekender", "/invite", "/auth/callback"];

export function isPublicAuthPath(pathname: string) {
  return PUBLIC_PATHS.some((path) => {
    if (path === "/") return pathname === "/";
    return pathname === path || pathname.startsWith(`${path}/`);
  });
}
