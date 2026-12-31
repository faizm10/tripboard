import { authBaseUrl, authSettings, databaseUrl } from "@/lib/env";
import { featureEnabled } from "@/lib/flags";

export const MCP_PATH = "/api/mcp";
export const AUTH_PATH = "/api/auth";
export const READ_SCOPE = "trips:read";
export const DRAFT_SCOPE = "trips:draft";
/** offline_access lets an app renew its short-lived token without sending the person back to sign in. */
export const CONNECT_SCOPES = [READ_SCOPE, DRAFT_SCOPE, "offline_access"];

export const ACCESS_TOKEN_SECONDS = 15 * 60;
export const REFRESH_TOKEN_SECONDS = 30 * 24 * 60 * 60;

/** The address people paste into Claude or ChatGPT. It is also the only audience our tokens are good for. */
export const mcpUrl = (baseUrl: string) => `${baseUrl}${MCP_PATH}`;
export const issuerUrl = (baseUrl: string) => `${baseUrl}${AUTH_PATH}`;
export const resourceMetadataUrl = (baseUrl: string) => `${baseUrl}/.well-known/oauth-protected-resource${MCP_PATH}`;

/** The public origin when apps can connect; null in demo mode, without a public address, or when switched off. */
export function connectBaseUrl() {
  if (!featureEnabled("connected_apps") || !authSettings() || !databaseUrl()) return null;
  return authBaseUrl() ?? null;
}

/** Routes under /api/auth that exist only for connected apps, so the kill switch can close them. */
export function isConnectAuthPath(pathname: string) {
  return pathname.startsWith(`${AUTH_PATH}/oauth2/`) || pathname.startsWith(`${AUTH_PATH}/.well-known/`) || pathname === `${AUTH_PATH}/jwks`;
}

/** An app picks its own name, so it is trimmed to something safe to show. */
export function appLabel(name: string | null | undefined) {
  const clean = (name ?? "").replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/\s+/g, " ").trim().slice(0, 60);
  return clean || "An unnamed app";
}

export type KnownApp = "claude" | "chatgpt";
const APP_HOSTS = new Map<string, KnownApp>([["claude.ai", "claude"], ["claude.com", "claude"], ["chatgpt.com", "chatgpt"]]);

/** Which app this is, judged by every address it can send people back to. Its own name proves nothing. */
export function knownApp(uris: readonly string[]): KnownApp | null {
  const apps = uris.map((uri) => {
    try {
      const url = new URL(uri);
      return url.protocol === "https:" ? (APP_HOSTS.get(url.host) ?? null) : null;
    } catch {
      return null;
    }
  });
  return apps.length && apps.every((app) => app === apps[0]) ? apps[0] : null;
}

/** Where an app sends people back to, and whether that is somewhere we recognise. */
export function redirectTarget(uri: string | null | undefined) {
  try {
    const url = new URL(uri ?? "");
    if (["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return { label: "an app on this computer", known: true };
    if (url.protocol !== "https:") return { label: `${url.protocol}//${url.host}`, known: false };
    return { label: url.host, known: APP_HOSTS.has(url.host) };
  } catch {
    return null;
  }
}
