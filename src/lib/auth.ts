import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { admin } from "better-auth/plugins/admin";
import { oAuthProxy } from "better-auth/plugins/oauth-proxy";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { isReadonlyCookieStoreError } from "@/lib/auth-errors";
import { CLOSED_AUTH_PATHS, connectedAppPlugins } from "@/lib/connect/auth-plugins";
import { PROXY_CALLBACK_PATH, proxyOptions } from "@/lib/auth-proxy";
import { authSettings } from "@/lib/env";
import { getDatabase } from "@/lib/db";
import { authSchema, authUsers } from "@/lib/db/auth-schema";

type Viewer = {
  id: string;
  name?: string | null;
  email?: string | null;
  image?: string | null;
  demo: boolean;
  restricted?: boolean;
};

function createAuth(settings: NonNullable<ReturnType<typeof authSettings>>, db: NonNullable<ReturnType<typeof getDatabase>>) {
  const previewOrigins = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]
    .filter((host): host is string => Boolean(host))
    .map((host) => `https://${host}`);
  const proxy = proxyOptions(settings);
  return betterAuth({
    secret: settings.secret,
    baseURL: settings.baseUrl,
    trustedOrigins: previewOrigins,
    database: drizzleAdapter(db, { provider: "pg", schema: authSchema }),
    // Ids are uuids, matching the rows brought over from Neon Auth and the
    // text user_id columns that point at them.
    advanced: { database: { generateId: () => crypto.randomUUID() } },
    emailAndPassword: { enabled: true },
    socialProviders: settings.google ? { google: settings.google } : {},
    session: { cookieCache: { enabled: true, maxAge: 300 } },
    // nextCookies must stay last so Server Actions can set the session cookie.
    plugins: [admin(), ...(proxy ? [oAuthProxy(proxy)] : []), ...(settings.baseUrl ? connectedAppPlugins(settings.baseUrl) : []), nextCookies()],
    // Only a preview may accept a passed-back sign-in. On the live site it would let anyone holding the
    // previews' secret sign in as someone else.
    disabledPaths: settings.proxy?.liveUrl ? CLOSED_AUTH_PATHS : [...CLOSED_AUTH_PATHS, PROXY_CALLBACK_PATH],
    logger: { level: "warn" },
    telemetry: { enabled: false },
  });
}

let instance: { key: string; auth: ReturnType<typeof createAuth> } | null = null;

export function isAuthConfigured() {
  return Boolean(authSettings() && getDatabase());
}

/** Whether to offer "Sign in with Google". Without auth at all, the button shows disabled as before. */
export function isGoogleSignInConfigured() {
  const settings = authSettings();
  return !settings || Boolean(settings.google);
}

/** Better Auth, or null when the secret or database is missing (demo mode). */
export function getAuth() {
  const settings = authSettings();
  const db = getDatabase();
  if (!settings || !db) return null;
  const key = `${settings.secret}|${settings.baseUrl}|${settings.google?.clientId ?? ""}|${settings.proxy?.secret ?? ""}|${settings.proxy?.liveUrl ?? ""}`;
  if (!instance || instance.key !== key) instance = { key, auth: createAuth(settings, db) };
  return instance.auth;
}

export async function getViewer(): Promise<Viewer | null> {
  const auth = getAuth();
  if (!auth) {
    return { id: "demo-user", name: "Faiz", email: "demo@tripboard.app", image: undefined, demo: true } satisfies Viewer;
  }
  try {
    const data = await auth.api.getSession({ headers: await headers() });
    if (!data?.user) return null;
    const viewer: Viewer = { id: data.user.id, name: data.user.name, email: data.user.email, image: data.user.image, demo: false };
    // Session data is cached in a cookie for five minutes. Consult the user row so
    // a newly suspended account loses access on its very next application request.
    const db = getDatabase();
    if (!db) return viewer;
    const [account] = await db
      .select({ banned: authUsers.banned })
      .from(authUsers)
      .where(eq(authUsers.id, viewer.id))
      .limit(1);
    return account?.banned ? { ...viewer, restricted: true } : viewer;
  } catch (error) {
    if (isReadonlyCookieStoreError(error)) return null;
    throw error;
  }
}
