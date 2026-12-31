import { and, eq } from "drizzle-orm";
import { createLocalJWKSet, jwtVerify, type JWK } from "jose";
import { appLabel, CONNECT_SCOPES, issuerUrl, mcpUrl, resourceMetadataUrl } from "@/lib/connect/config";
import type { getDatabase } from "@/lib/db";
import { authJwks, authUsers, oauthClients, oauthConsents } from "@/lib/db/auth-schema";
import type { TripViewer } from "@/lib/types";

type Database = NonNullable<ReturnType<typeof getDatabase>>;

export type ConnectedAccess = { viewer: TripViewer; clientId: string; appName: string; scopes: Set<string> };

export function bearerToken(header: string | null) {
  return header?.match(/^Bearer ([A-Za-z0-9._~+/-]+=*)$/i)?.[1] ?? null;
}

type TokenClaims = { userId: string; clientId: string; scopes: string[]; issuedAt: number };

/** Checks the signature, expiry, issuer and audience. Anything that isn't one of our app tokens comes back null. */
export async function verifyAppToken(token: string, keys: JWK[], baseUrl: string): Promise<TokenClaims | null> {
  try {
    const { payload } = await jwtVerify(token, createLocalJWKSet({ keys }), {
      algorithms: ["EdDSA"],
      issuer: issuerUrl(baseUrl),
      audience: mcpUrl(baseUrl),
      requiredClaims: ["sub", "azp", "scope", "iat", "exp"],
    });
    if (typeof payload.sub !== "string" || typeof payload.azp !== "string" || typeof payload.scope !== "string") return null;
    if (!/^[0-9a-f-]{36}$/i.test(payload.sub)) return null;
    return { userId: payload.sub, clientId: payload.azp, scopes: payload.scope.split(" "), issuedAt: payload.iat! };
  } catch {
    return null;
  }
}

/**
 * Who a request speaks for. The token alone is never enough: the connection, the app and the account
 * are read again on every call, so Disconnect and a suspension take effect straight away.
 */
export async function connectedAccess(db: Database, request: Request, baseUrl: string): Promise<ConnectedAccess | null> {
  const token = bearerToken(request.headers.get("authorization"));
  if (!token) return null;
  const rows = await db.select({ id: authJwks.id, publicKey: authJwks.publicKey }).from(authJwks);
  const claims = await verifyAppToken(token, rows.map((row) => ({ ...(JSON.parse(row.publicKey) as JWK), kid: row.id })), baseUrl);
  if (!claims) return null;
  const [connection] = await db
    .select({
      scopes: oauthConsents.scopes,
      connectedAt: oauthConsents.createdAt,
      appName: oauthClients.name,
      appDisabled: oauthClients.disabled,
      name: authUsers.name,
      email: authUsers.email,
      image: authUsers.image,
      banned: authUsers.banned,
    })
    .from(oauthConsents)
    .innerJoin(oauthClients, eq(oauthClients.clientId, oauthConsents.clientId))
    .innerJoin(authUsers, eq(authUsers.id, oauthConsents.userId))
    .where(and(eq(oauthConsents.userId, claims.userId), eq(oauthConsents.clientId, claims.clientId)))
    .limit(1);
  if (!connection || connection.banned || connection.appDisabled) return null;
  // A token from before a disconnect stays dead even if the same app is connected again.
  if (claims.issuedAt < Math.floor(connection.connectedAt.getTime() / 1000)) return null;
  return {
    viewer: { id: claims.userId, name: connection.name, email: connection.email, image: connection.image },
    clientId: claims.clientId,
    appName: appLabel(connection.appName),
    scopes: new Set(claims.scopes.filter((scope) => connection.scopes.includes(scope))),
  };
}

/** The 401 that tells an app where to sign the person in. */
export function signInChallenge(baseUrl: string, hadToken: boolean) {
  const parts = [`resource_metadata="${resourceMetadataUrl(baseUrl)}"`, `scope="${CONNECT_SCOPES.join(" ")}"`];
  if (hadToken) parts.unshift('error="invalid_token"');
  return Response.json(
    { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Connect to Tripboard first." } },
    { status: 401, headers: { "WWW-Authenticate": `Bearer ${parts.join(", ")}`, "Cache-Control": "no-store" } },
  );
}
