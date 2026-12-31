import { oauthProvider } from "@better-auth/oauth-provider";
import { APIError } from "better-auth/api";
import { jwt } from "better-auth/plugins/jwt";
import { ACCESS_TOKEN_SECONDS, CONNECT_SCOPES, mcpUrl, REFRESH_TOKEN_SECONDS } from "@/lib/connect/config";

/** Better Auth routes the plugins add that connected apps never need. */
export const CLOSED_AUTH_PATHS = [
  "/token",
  "/oauth2/create-client",
  "/oauth2/get-client",
  "/oauth2/get-clients",
  "/oauth2/update-client",
  "/oauth2/delete-client",
  "/oauth2/client/rotate-secret",
  "/oauth2/public-client",
  "/oauth2/public-client-prelogin",
  "/oauth2/get-consent",
  "/oauth2/get-consents",
  "/oauth2/update-consent",
  "/oauth2/delete-consent",
  "/oauth2/userinfo",
  "/oauth2/end-session",
];

/**
 * Lets Claude, ChatGPT and other MCP apps sign people in to Tripboard with OAuth 2.1. Apps register
 * themselves, always use PKCE, and get tokens that only work at /api/mcp.
 */
export function connectedAppPlugins(baseUrl: string) {
  return [
    jwt({ disableSettingJwtHeader: true }),
    oauthProvider({
      loginPage: "/connect",
      consentPage: "/connect/approve",
      scopes: CONNECT_SCOPES,
      validAudiences: [mcpUrl(baseUrl)],
      grantTypes: ["authorization_code", "refresh_token"],
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      accessTokenExpiresIn: ACCESS_TOKEN_SECONDS,
      refreshTokenExpiresIn: REFRESH_TOKEN_SECONDS,
      // Claude and ChatGPT register and renew from shared servers, so the per-address limits sit above the defaults.
      rateLimit: { register: { window: 60, max: 30 }, token: { window: 60, max: 120 } },
      customAccessTokenClaims: ({ user }) => {
        if ((user as { banned?: boolean | null } | null | undefined)?.banned) {
          throw new APIError("FORBIDDEN", { error: "access_denied", error_description: "This account is suspended." });
        }
        return {};
      },
      silenceWarnings: { oauthAuthServerConfig: true, openidConfig: true },
    }),
  ];
}
