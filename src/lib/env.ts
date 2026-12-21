/**
 * Reads an environment value, treating blanks and the "[SENSITIVE]" placeholder that
 * `vercel env pull` writes for secrets as missing, so local setups fall back to demo mode
 * instead of crashing on a value that only looks configured.
 */
export function envValue(name: string) {
  const value = process.env[name]?.trim();
  if (!value || value === "[SENSITIVE]") return undefined;
  return value;
}

const warned = new Set<string>();
export function warnOnce(key: string, message: string) {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(`[tripboard] ${message}`);
}

export function databaseUrl() {
  const url = envValue("DATABASE_URL");
  if (!url) return undefined;
  if (!/^postgres(ql)?:\/\//.test(url)) {
    warnOnce("database-url", "DATABASE_URL isn't a postgres:// URL, so the app is running in demo mode.");
    return undefined;
  }
  return url;
}

/** Encrypts the API keys people save for the assistant. Under 32 characters counts as unset. */
export function aiKeysSecret() {
  const secret = envValue("AI_KEYS_SECRET");
  return secret && secret.length >= 32 ? secret : undefined;
}

/** The Supabase session-pooler (or direct) URL, for drizzle-kit and dumps. Falls back to DATABASE_URL. */
export function directDatabaseUrl() {
  return envValue("DATABASE_URL_DIRECT") ?? databaseUrl();
}

/**
 * The public origin Better Auth signs cookies and OAuth callbacks for. Production
 * sets BETTER_AUTH_URL; previews fall back to their own Vercel URL.
 */
export function authBaseUrl() {
  const explicit = envValue("BETTER_AUTH_URL");
  if (explicit) return explicit.replace(/\/$/, "");
  const vercel = envValue("VERCEL_URL");
  return vercel ? `https://${vercel}` : undefined;
}

/**
 * Sign-in needs a secret of at least 32 characters. Google is optional: without
 * its client id and secret, only email sign-in is offered.
 */
export function authSettings() {
  const secret = envValue("BETTER_AUTH_SECRET");
  if (!secret) return null;
  if (secret.length < 32) {
    warnOnce("auth-secret", "BETTER_AUTH_SECRET is shorter than 32 characters, so sign-in is off. Generate one with: openssl rand -base64 32");
    return null;
  }
  const clientId = envValue("GOOGLE_CLIENT_ID");
  const clientSecret = envValue("GOOGLE_CLIENT_SECRET");
  return {
    secret,
    baseUrl: authBaseUrl(),
    google: clientId && clientSecret ? { clientId, clientSecret } : null,
  };
}
